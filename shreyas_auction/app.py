from flask import Flask, render_template, jsonify, request, session
import sqlite3, json, os, random
from datetime import datetime

app = Flask(__name__)
app.secret_key = 'shreyas_auction_2026_secret'
DB = 'auction.db'

# ── DB helpers ──────────────────────────────────────
def get_db():
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    return conn

def query(sql, args=(), one=False):
    conn = get_db()
    cur = conn.execute(sql, args)
    rv = cur.fetchall()
    conn.close()
    return (rv[0] if rv else None) if one else rv

def execute(sql, args=()):
    conn = get_db()
    cur = conn.execute(sql, args)
    conn.commit()
    lid = cur.lastrowid
    conn.close()
    return lid

# ── Pages ────────────────────────────────────────────
@app.route('/')
def home():
    stats = {
        'total_players': query('SELECT COUNT(*) as c FROM players', one=True)['c'],
        'total_teams':   query('SELECT COUNT(*) as c FROM teams', one=True)['c'],
        'auctions_held': query('SELECT COUNT(*) as c FROM auctions', one=True)['c'],
    }
    top_players = query('''SELECT p.*, t.short_name as team_short, t.primary_color
                           FROM players p LEFT JOIN teams t ON p.current_team_id=t.id
                           ORDER BY p.base_price DESC LIMIT 6''')
    return render_template('home.html', stats=stats, top_players=top_players)

@app.route('/players')
def players():
    role    = request.args.get('role','all')
    country = request.args.get('country','all')
    search  = request.args.get('search','')
    sort    = request.args.get('sort','base_price')
    page    = int(request.args.get('page', 1))
    per     = 20

    sql  = '''SELECT p.*, t.short_name as team_short, t.primary_color, t.text_color
              FROM players p LEFT JOIN teams t ON p.current_team_id=t.id WHERE 1=1'''
    args = []
    if role != 'all':    sql += ' AND p.role=?';          args.append(role)
    if country != 'all': sql += ' AND p.nationality=?';   args.append(country)
    if search:           sql += ' AND p.name LIKE ?';     args.append(f'%{search}%')
    valid_sorts = ['base_price','name','ipl_matches','rating']
    if sort not in valid_sorts: sort = 'base_price'
    sql += f' ORDER BY p.{sort} DESC'
    total = len(query(sql, args))
    sql  += f' LIMIT {per} OFFSET {(page-1)*per}'
    plist = query(sql, args)

    countries = [r['nationality'] for r in query('SELECT DISTINCT nationality FROM players ORDER BY nationality')]
    return render_template('players.html', players=plist, role=role, country=country,
                           search=search, sort=sort, page=page,
                           total=total, per=per, countries=countries)

@app.route('/player/<int:pid>')
def player_detail(pid):
    p = query('SELECT p.*, t.short_name as team_short, t.name as team_name, t.primary_color, t.secondary_color, t.text_color FROM players p LEFT JOIN teams t ON p.current_team_id=t.id WHERE p.id=?', (pid,), one=True)
    if not p: return 'Player not found', 404
    hist = query('''SELECT ah.price_paid, ah.lot_number, a.name as auction_name, a.year,
                    t.short_name as buyer_short, t.primary_color
                    FROM auction_history ah
                    JOIN auctions a ON ah.auction_id=a.id
                    JOIN teams t ON ah.team_id=t.id
                    WHERE ah.player_id=? ORDER BY a.year DESC''', (pid,))
    return render_template('player_detail.html', player=p, history=hist)

@app.route('/teams')
def teams():
    teams = query('''SELECT t.*, COUNT(p.id) as squad_count,
                     COALESCE(SUM(p.base_price),0) as total_value
                     FROM teams t LEFT JOIN players p ON p.current_team_id=t.id
                     GROUP BY t.id ORDER BY t.name''')
    return render_template('teams.html', teams=teams)

@app.route('/team/<int:tid>')
def team_detail(tid):
    t = query('SELECT * FROM teams WHERE id=?', (tid,), one=True)
    if not t: return 'Team not found', 404
    squad = query('SELECT * FROM players WHERE current_team_id=? ORDER BY role, base_price DESC', (tid,))
    role_counts = {'bat':0,'bowl':0,'all':0,'wk':0}
    for p in squad: role_counts[p['role']] = role_counts.get(p['role'],0)+1
    return render_template('team_detail.html', team=t, squad=squad, role_counts=role_counts)

@app.route('/auction')
def auction():
    teams = query('SELECT * FROM teams ORDER BY name')
    return render_template('auction.html', teams=teams)

@app.route('/history')
def history():
    auctions = query('SELECT * FROM auctions ORDER BY year DESC')
    recent   = query('''SELECT ah.*, p.name as player_name, p.role, p.nationality,
                        t.short_name as team_short, t.primary_color, t.text_color,
                        a.name as auction_name, a.year
                        FROM auction_history ah
                        JOIN players p ON ah.player_id=p.id
                        JOIN teams t ON ah.team_id=t.id
                        JOIN auctions a ON ah.auction_id=a.id
                        ORDER BY ah.id DESC LIMIT 50''')
    return render_template('history.html', auctions=auctions, recent=recent)

# ── API ──────────────────────────────────────────────
@app.route('/api/players')
def api_players():
    players = query('SELECT id,name,role,nationality,base_price,rating,jersey_number FROM players ORDER BY base_price DESC')
    return jsonify([dict(p) for p in players])

@app.route('/api/teams')
def api_teams():
    teams = query('SELECT * FROM teams ORDER BY name')
    return jsonify([dict(t) for t in teams])

@app.route('/api/auction/start', methods=['POST'])
def api_auction_start():
    data = request.json
    aid = execute('INSERT INTO auctions (name, year, purse_per_team, status) VALUES (?,?,?,?)',
                  (f"Shreyas Auction {datetime.now().year}", datetime.now().year,
                   data.get('purse', 1200), 'active'))
    players = query('SELECT id,name,role,nationality,base_price,rating,jersey_number FROM players ORDER BY RANDOM()')
    return jsonify({'auction_id': aid, 'players': [dict(p) for p in players]})

@app.route('/api/auction/sold', methods=['POST'])
def api_auction_sold():
    data = request.json
    execute('INSERT INTO auction_history (auction_id,player_id,team_id,price_paid,lot_number) VALUES (?,?,?,?,?)',
            (data['auction_id'], data['player_id'], data['team_id'], data['price'], data['lot']))
    return jsonify({'ok': True})

@app.route('/api/stats')
def api_stats():
    by_role    = query('SELECT role, COUNT(*) as cnt, AVG(base_price) as avg_price FROM players GROUP BY role')
    by_country = query('SELECT nationality, COUNT(*) as cnt FROM players GROUP BY nationality ORDER BY cnt DESC LIMIT 8')
    top_priced = query('SELECT name, base_price, role, nationality FROM players ORDER BY base_price DESC LIMIT 10')
    return jsonify({
        'by_role':    [dict(r) for r in by_role],
        'by_country': [dict(r) for r in by_country],
        'top_priced': [dict(r) for r in top_priced],
    })

# ── Init DB ──────────────────────────────────────────
def init_db():
    conn = get_db()
    conn.executescript('''
        CREATE TABLE IF NOT EXISTS teams (
            id INTEGER PRIMARY KEY,
            name TEXT, short_name TEXT, city TEXT,
            primary_color TEXT, secondary_color TEXT, text_color TEXT,
            bg_gradient TEXT, founded INTEGER, titles INTEGER
        );
        CREATE TABLE IF NOT EXISTS players (
            id INTEGER PRIMARY KEY,
            name TEXT, nationality TEXT, role TEXT,
            jersey_number INTEGER, base_price INTEGER,
            ipl_matches INTEGER, ipl_runs INTEGER, ipl_wickets INTEGER,
            batting_avg REAL, bowling_avg REAL, strike_rate REAL, economy REAL,
            rating INTEGER, current_team_id INTEGER,
            FOREIGN KEY(current_team_id) REFERENCES teams(id)
        );
        CREATE TABLE IF NOT EXISTS auctions (
            id INTEGER PRIMARY KEY,
            name TEXT, year INTEGER, purse_per_team INTEGER,
            status TEXT DEFAULT 'active',
            created_at TEXT DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS auction_history (
            id INTEGER PRIMARY KEY,
            auction_id INTEGER, player_id INTEGER, team_id INTEGER,
            price_paid INTEGER, lot_number INTEGER,
            FOREIGN KEY(auction_id) REFERENCES auctions(id),
            FOREIGN KEY(player_id) REFERENCES players(id),
            FOREIGN KEY(team_id) REFERENCES teams(id)
        );
    ''')
    conn.commit()

    # Seed only if empty
    if conn.execute('SELECT COUNT(*) FROM teams').fetchone()[0] == 0:
        seed_teams(conn)
    if conn.execute('SELECT COUNT(*) FROM players').fetchone()[0] == 0:
        seed_players(conn)
    conn.close()

def seed_teams(conn):
    teams = [
        (1,'Mumbai Indians','MI','Mumbai','#004BA0','#D4AF37','#D4AF37','linear-gradient(135deg,#004BA0,#002d6e)',2008,5),
        (2,'Chennai Super Kings','CSK','Chennai','#F9CD05','#0081C8','#002244','linear-gradient(135deg,#F9CD05,#d4aa00)',2008,5),
        (3,'Royal Challengers Bengaluru','RCB','Bengaluru','#CC0000','#D4AF37','#D4AF37','linear-gradient(135deg,#CC0000,#8b0000)',2008,0),
        (4,'Kolkata Knight Riders','KKR','Kolkata','#3A225D','#B3A123','#B3A123','linear-gradient(135deg,#3A225D,#251445)',2008,3),
        (5,'Delhi Capitals','DC','Delhi','#004C97','#EF1C24','#EF1C24','linear-gradient(135deg,#004C97,#002d5c)',2008,0),
        (6,'Sunrisers Hyderabad','SRH','Hyderabad','#FF822A','#000000','#FFFFFF','linear-gradient(135deg,#FF822A,#cc5500)',2013,1),
        (7,'Punjab Kings','PBKS','Mohali','#ED1B24','#A7A9AC','#FFFFFF','linear-gradient(135deg,#ED1B24,#a80d14)',2008,0),
        (8,'Rajasthan Royals','RR','Jaipur','#2D4EA2','#E8C5D4','#E8C5D4','linear-gradient(135deg,#2D4EA2,#1a2e6b)',2008,2),
        (9,'Gujarat Titans','GT','Ahmedabad','#1C2B5E','#C8A84B','#C8A84B','linear-gradient(135deg,#1C2B5E,#0d1530)',2022,1),
        (10,'Lucknow Super Giants','LSG','Lucknow','#A72056','#FFCC00','#FFCC00','linear-gradient(135deg,#A72056,#6b0f35)',2022,0),
    ]
    conn.executemany('INSERT INTO teams VALUES (?,?,?,?,?,?,?,?,?,?)', teams)
    conn.commit()

def seed_players(conn):
    # (name, nationality, role, jersey, base_price, matches, runs, wickets, bat_avg, bowl_avg, sr, econ, rating, team_id)
    players = [
        # ── INDIA BATTERS ──
        ('Virat Kohli','India','bat',18,200,237,7263,4,37.97,None,130.0,None,98,3),
        ('Rohit Sharma','India','bat',45,200,243,6211,15,29.56,None,130.4,None,95,1),
        ('Shubman Gill','India','bat',77,175,97,3261,2,40.26,None,147.9,None,89,9),
        ('Yashasvi Jaiswal','India','bat',58,175,54,2002,0,46.56,None,163.5,None,88,8),
        ('Ruturaj Gaikwad','India','bat',31,140,96,2884,3,36.25,None,136.8,None,84,2),
        ('Tilak Varma','India','bat',9,140,68,1983,2,40.47,None,145.2,None,83,1),
        ('Rinku Singh','India','bat',3,120,61,1241,0,35.46,None,149.8,None,80,4),
        ('Devdutt Padikkal','India','bat',19,80,79,1743,0,28.9,None,130.2,None,75,None),
        ('Prithvi Shaw','India','bat',100,60,99,2473,0,26.3,None,147.4,None,70,None),
        ('Manish Pandey','India','bat',44,40,170,3673,0,23.5,None,126.2,None,65,None),
        ('Mayank Agarwal','India','bat',45,40,107,2751,0,26.7,None,141.5,None,64,None),
        ('Abhishek Sharma','India','all',4,160,57,1384,14,30.8,28.5,168.2,7.8,87,6),
        ('Shahrukh Khan','India','bat',9,50,63,793,0,20.9,None,157.1,None,68,7),

        # ── INDIA WK ──
        ('KL Rahul','India','wk',1,175,140,4441,0,34.7,None,136.1,None,90,None),
        ('Sanju Samson','India','wk',9,160,171,4598,0,29.6,None,140.6,None,88,8),
        ('Ishan Kishan','India','wk',11,140,112,2793,0,26.4,None,138.7,None,82,None),
        ('Dhruv Jurel','India','wk',23,60,27,502,0,23.9,None,146.2,None,72,None),
        ('Rishabh Pant','India','wk',17,200,98,3284,0,35.7,None,148.2,None,92,5),

        # ── INDIA BOWLERS ──
        ('Jasprit Bumrah','India','bowl',93,200,132,None,158,None,22.1,None,6.34,99,1),
        ('Mohammed Shami','India','bowl',11,120,94,None,97,None,24.3,None,7.58,85,9),
        ('Arshdeep Singh','India','bowl',2,140,75,None,98,None,26.8,None,8.49,84,7),
        ('Kuldeep Yadav','India','bowl',30,140,85,None,108,None,22.7,None,8.15,85,5),
        ('Yuzvendra Chahal','India','bowl',3,80,142,None,205,None,20.6,None,7.59,82,None),
        ('Bhuvneshwar Kumar','India','bowl',15,60,177,None,184,None,24.0,None,7.74,76,6),
        ('Deepak Chahar','India','bowl',90,60,98,None,82,None,26.4,None,7.9,74,2),
        ('T Natarajan','India','bowl',5,70,76,None,80,None,28.0,None,8.82,72,6),
        ('Avesh Khan','India','bowl',14,60,77,None,81,None,30.2,None,9.08,70,10),
        ('Harshit Rana','India','bowl',31,60,19,None,24,None,29.1,None,9.4,70,4),
        ('Yash Dayal','India','bowl',24,40,28,None,27,None,33.2,None,10.1,65,9),
        ('Umesh Yadav','India','bowl',7,50,131,None,131,None,29.8,None,8.87,72,None),
        ('Karn Sharma','India','bowl',12,30,89,None,96,None,25.9,None,8.34,66,None),
        ('Sai Kishore','India','bowl',21,50,44,None,47,None,24.5,None,7.9,68,9),

        # ── INDIA ALL-ROUNDERS ──
        ('Hardik Pandya','India','all',33,175,141,1547,64,22.6,30.2,147.8,8.86,91,1),
        ('Ravindra Jadeja','India','all',8,160,227,2706,135,23.4,29.1,127.5,7.62,92,2),
        ('Axar Patel','India','all',20,130,154,1216,106,19.7,27.8,138.2,7.2,85,5),
        ('Shardul Thakur','India','all',54,70,91,597,96,18.1,30.7,148.2,9.25,74,None),
        ('Krunal Pandya','India','all',24,70,113,1512,70,21.2,35.2,136.5,8.11,74,None),
        ('Washington Sundar','India','all',5,100,58,614,50,19.7,28.4,127.2,6.97,76,3),
        ('Riyan Parag','India','all',5,120,90,1561,18,26.7,36.1,146.3,8.4,80,8),
        ('Shivam Dube','India','all',64,100,94,1496,15,25.1,41.2,157.7,9.11,78,2),
        ('Shams Mulani','India','all',32,30,12,48,10,13.5,38.5,118.5,7.94,60,None),

        # ── AUSTRALIA ──
        ('David Warner','Australia','bat',31,100,176,6565,5,41.4,None,142.2,None,85,None),
        ('Travis Head','Australia','bat',62,175,49,1567,3,37.9,None,191.3,None,87,6),
        ('Glenn Maxwell','Australia','all',32,160,121,3063,35,26.4,39.8,154.3,8.42,88,3),
        ('Pat Cummins','Australia','bowl',30,175,99,None,119,None,28.3,None,8.37,87,4),
        ('Mitchell Starc','Australia','bowl',56,200,78,None,105,None,24.5,None,8.46,86,4),
        ('Josh Hazlewood','Australia','bowl',38,120,62,None,69,None,26.3,None,7.71,82,3),
        ('Marcus Stoinis','Australia','all',10,90,89,1982,28,25.7,35.9,147.2,8.78,78,None),
        ('Cameron Green','Australia','all',51,175,31,639,9,22.4,45.6,149.4,9.8,80,1),
        ('Tim David','Singapore','bat',8,140,47,1159,0,30.5,None,147.6,None,83,1),

        # ── ENGLAND ──
        ('Jos Buttler','England','wk',6,175,110,3855,0,37.4,None,149.0,None,90,None),
        ('Ben Stokes','England','all',55,175,45,924,30,25.7,34.2,131.8,9.35,87,None),
        ('Jofra Archer','England','bowl',22,160,38,None,50,None,26.0,None,7.13,85,1),
        ('Sam Curran','England','all',58,200,71,964,69,18.7,28.4,139.2,8.78,87,7),
        ('Liam Livingstone','England','all',23,120,72,1484,24,24.7,34.2,151.5,9.22,82,7),
        ('Mark Wood','England','bowl',33,120,25,None,29,None,27.6,None,8.58,80,10),
        ('Phil Salt','England','wk',4,140,35,1057,0,32.9,None,162.2,None,84,4),

        # ── SOUTH AFRICA ──
        ('Faf du Plessis','South Africa','bat',13,120,140,4417,4,32.2,None,138.0,None,84,3),
        ('Quinton de Kock','South Africa','wk',55,120,112,3454,0,32.7,None,135.9,None,84,10),
        ('Heinrich Klaasen','South Africa','wk',50,140,94,2614,0,35.3,None,166.8,None,87,6),
        ('Kagiso Rabada','South Africa','bowl',25,175,93,None,115,None,24.7,None,8.24,88,7),
        ('Anrich Nortje','South Africa','bowl',29,140,46,None,50,None,24.8,None,8.45,84,5),
        ('David Miller','South Africa','bat',10,80,115,2768,0,29.1,None,138.9,None,79,9),
        ('Reeza Hendricks','South Africa','bat',19,40,14,310,0,25.8,None,130.5,None,64,None),

        # ── NEW ZEALAND ──
        ('Trent Boult','New Zealand','bowl',22,120,108,None,125,None,24.3,None,8.14,84,8),
        ('Devon Conway','New Zealand','wk',31,120,42,1186,0,35.9,None,139.4,None,83,2),
        ('Daryl Mitchell','New Zealand','all',28,80,22,427,8,22.5,42.5,132.8,9.21,73,None),
        ('Lockie Ferguson','New Zealand','bowl',17,80,46,None,51,None,28.1,None,8.63,76,9),
        ('Mitchell Santner','New Zealand','all',50,70,48,249,43,14.7,24.8,112.5,7.22,72,2),

        # ── WEST INDIES ──
        ('Andre Russell','West Indies','all',12,175,121,2174,93,22.9,23.3,178.6,9.35,91,4),
        ('Sunil Narine','West Indies','all',74,160,178,2174,204,17.3,19.7,153.9,6.67,90,4),
        ('Nicholas Pooran','West Indies','wk',28,100,82,2014,0,27.4,None,162.3,None,83,10),
        ('Shimron Hetmyer','West Indies','bat',9,80,87,1836,0,27.0,None,147.2,None,77,8),
        ('Romario Shepherd','West Indies','all',12,60,34,497,35,19.7,27.4,144.3,9.11,70,9),
        ('Alzarri Joseph','West Indies','bowl',23,80,40,None,51,None,28.4,None,8.83,75,1),
        ('Jason Holder','West Indies','all',5,60,73,524,68,16.8,30.4,120.8,8.57,75,None),

        # ── AFGHANISTAN ──
        ('Rashid Khan','Afghanistan','bowl',19,200,92,None,116,None,18.7,None,6.17,97,9),
        ('Mohammad Nabi','Afghanistan','all',17,60,59,699,52,20.1,26.4,126.3,7.54,73,None),
        ('Naveen ul Haq','Afghanistan','bowl',9,60,38,None,47,None,30.1,None,9.12,70,10),
        ('Mujeeb ur Rahman','Afghanistan','bowl',7,80,35,None,42,None,23.5,None,7.41,75,None),

        # ── SRI LANKA ──
        ('Wanindu Hasaranga','Sri Lanka','all',41,120,46,398,58,15.3,18.7,124.5,7.81,81,3),
        ('Pathum Nissanka','Sri Lanka','bat',23,60,19,456,0,27.3,None,131.5,None,70,None),
        ('Dushmantha Chameera','Sri Lanka','bowl',11,60,29,None,31,None,27.9,None,8.64,68,None),
        ('Maheesh Theekshana','Sri Lanka','bowl',6,80,36,None,41,None,22.8,None,7.26,74,2),

        # ── PAKISTAN ──
        ('Babar Azam','Pakistan','bat',56,120,36,1054,0,32.9,None,125.6,None,82,None),
        ('Shaheen Afridi','Pakistan','bowl',10,100,23,None,26,None,28.1,None,8.47,78,None),
        ('Shadab Khan','Pakistan','all',16,80,30,319,27,18.3,24.3,122.7,7.94,74,None),

        # ── ZIMBABWE / OTHER ──
        ('Sikandar Raza','Zimbabwe','all',34,60,42,787,43,21.3,24.5,138.3,7.83,73,None),
        ('Ryan Burl','Zimbabwe','all',5,40,13,148,9,16.4,29.8,118.6,8.41,62,None),
    ]
    conn.executemany('''INSERT INTO players
        (name,nationality,role,jersey_number,base_price,ipl_matches,ipl_runs,ipl_wickets,
         batting_avg,bowling_avg,strike_rate,economy,rating,current_team_id)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', players)
    conn.commit()

if __name__ == "__main__":
    init_db()
    print("\n🏏  Shreyas Auction Simulation 2026")

    port = int(os.environ.get("PORT", 10000))
    app.run(host="0.0.0.0", port=port)
