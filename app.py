from flask import Flask, render_template, request, jsonify, session
from werkzeug.security import generate_password_hash, check_password_hash
from pathlib import Path
from contextlib import contextmanager
import sqlite3
import os
import re
import math
from datetime import date


app = Flask(__name__)
import secrets

secret_path = Path(__file__).resolve().parent / ".secret_key"

if not os.environ.get("SECRET_KEY") and not secret_path.exists():
    secret_path.write_text(
        secrets.token_hex(32),
        encoding="utf-8"
    )

app.secret_key = (
    os.environ.get("SECRET_KEY")
    or secret_path.read_text(encoding="utf-8").strip()
)

app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024 * 1024

KW_DEMO_MODE = os.environ.get("KW_DEMO_MODE") == "1"

DB_PATH = Path(__file__).resolve().parent / (
    "database_demo.db" if KW_DEMO_MODE else "database.db"
)

if KW_DEMO_MODE:
    app.config["SESSION_COOKIE_NAME"] = "kw_demo_session"


@contextmanager
def connect_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    with connect_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                username TEXT UNIQUE NOT NULL,
                email TEXT UNIQUE,
                password TEXT NOT NULL,
                role TEXT DEFAULT 'staff',
                account_type TEXT DEFAULT 'freelancer',
                country TEXT,
                city TEXT,
                whatsapp TEXT,
                dob TEXT,
                avatar TEXT,
                cover TEXT,
                bio TEXT,
                skills TEXT,
                commission REAL DEFAULT 5,
                active INTEGER DEFAULT 1,
                last_login TEXT,
                last_logout TEXT,
                last_seen TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS projects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                category TEXT,
                skills TEXT,
                budget_min REAL NOT NULL,
                budget_max REAL NOT NULL,
                duration INTEGER NOT NULL,
                status TEXT DEFAULT 'open',
                freelancer_id INTEGER,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(owner_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS offers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                price REAL NOT NULL,
                duration INTEGER NOT NULL,
                description TEXT NOT NULL,
                status TEXT DEFAULT 'pending',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(project_id, user_id),
                FOREIGN KEY(project_id) REFERENCES projects(id),
                FOREIGN KEY(user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS services (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                category TEXT,
                price REAL NOT NULL,
                duration INTEGER NOT NULL,
                image TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(owner_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sender_id INTEGER NOT NULL,
                receiver_id INTEGER NOT NULL,
                message TEXT NOT NULL,
                is_read INTEGER DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS portfolio (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                description TEXT,
                image TEXT,
                link TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS freelance_reviews (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                reviewer_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                rating INTEGER CHECK(rating BETWEEN 1 AND 5),
                comment TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(project_id, reviewer_id)
            );

            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                message TEXT NOT NULL,
                is_read INTEGER DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS followers (
                follower_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                PRIMARY KEY(follower_id, user_id)
            );
        """)

        columns = {
            r[1] for r in
            conn.execute("PRAGMA table_info(users)")
        }

        new_columns = {
            "account_type": "TEXT DEFAULT 'freelancer'",
            "avatar": "TEXT",
            "cover": "TEXT",
            "bio": "TEXT",
            "skills": "TEXT",
            "commission": "REAL DEFAULT 5",
            "active": "INTEGER DEFAULT 1",
            "last_login": "TEXT",
            "last_logout": "TEXT",
            "last_seen": "TEXT"
        }

        for name, definition in new_columns.items():
            if name not in columns:
                conn.execute(
                    f"ALTER TABLE users ADD COLUMN {name} {definition}"
                )

        conn.execute("""
            UPDATE users SET account_type = 'freelancer'
            WHERE account_type = 'seller'
        """)

        conn.execute("""
            UPDATE users SET account_type = 'client'
            WHERE account_type = 'buyer'
        """)

        conn.execute("""
            UPDATE users SET account_type = 'admin'
            WHERE role = 'super_admin'
        """)

        admin = conn.execute("""
            SELECT id FROM users
            WHERE username = ?
        """, ("0101",)).fetchone()

        if not admin:
            admin_password = os.environ.get("ADMIN_PASSWORD")

            if not admin_password or len(admin_password) < 12:
                raise RuntimeError(
                    "Set a strong ADMIN_PASSWORD before creating the admin."
                )

            conn.execute("""
                INSERT INTO users
                (name, username, password, role, account_type)
                VALUES (?, ?, ?, ?, ?)
            """, (
                "المدير العام",
                "0101",
                generate_password_hash(
                    admin_password
                ),
                "super_admin",
                "admin"
            ))

    print("Abu Kanan Platform Ready!")


def error(message, status=400):
    return jsonify(success=False, message=message), status

def current_user(conn):
    user = conn.execute("""
        SELECT * FROM users
        WHERE id = ? AND active = 1
    """, (session.get("user_id"),)).fetchone()

    if not user:
        return None

    import hashlib
    fingerprint = hashlib.sha256(
        user["password"].encode("utf-8")
    ).hexdigest()

    if session.get("auth_version") != fingerprint:
        session.clear()
        return None

    return user
def is_admin(user):
    return bool(user and user["role"] == "super_admin")



def public_user(user):

    official = user["role"] == "super_admin"

    return {
        "id": user["id"],
        "name": "Abu Kanan" if official else user["name"],
        "username": user["username"],
        "role": user["role"],
        "account_type": user["account_type"],
        "avatar": user["avatar"],
        "cover": user["cover"],
        "bio": user["bio"],
        "skills": user["skills"],
        "country": user["country"],
        "city": user["city"],
        "verified": official,
        "official": official
    }



def notify(conn, uid, message):
    conn.execute("""
        INSERT INTO notifications (user_id, message)
        VALUES (?, ?)
    """, (uid, message))


def json_data():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def valid_image(value):
    return isinstance(value, str) and len(value) <= 2000000 and (
        not value or value.startswith((
            "https://",
            "data:image/jpeg;base64,",
            "data:image/png;base64,",
            "data:image/webp;base64,"
        ))
    )


# =====================================
# HOME
# =====================================
@app.route("/")
@app.route("/projects")
@app.route("/projects/<int:pid>")
@app.route("/projects/<int:pid>/offers")
@app.route("/services")
@app.route("/services/<int:sid>")
@app.route("/freelancers")
@app.route("/profile/<int:uid>")
@app.route("/login")
@app.route("/register")
@app.route("/messages")
@app.route("/notifications")
@app.route("/wallet")
@app.route("/dashboard")
@app.route("/settings")
@app.route("/welcome")
@app.route("/terms")
@app.route("/privacy")
@app.route("/help")
@app.route("/instructions")
@app.route("/favorites")
@app.route("/verification")
@app.route("/forgot-password")
@app.route("/reset-password")
@app.route("/change-password")
@app.route("/register-success")
@app.route("/complete-profile")
@app.route("/service-orders")
@app.route("/my-projects")
@app.route("/my-services")
@app.route("/transactions")
@app.route("/search")
def home(pid=None, sid=None, uid=None):
    return render_template("index.html")


# =====================================
# REGISTER
# =====================================

@app.route("/api/register", methods=["POST"])
def register():
    data = json_data()

    name = str(data.get("name", "")).strip()
    username = str(data.get("username", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    account_type = data.get("account_type")
    country = str(data.get("country", "")).strip()
    city = str(data.get("city", "")).strip()

    if not country or len(country) > 100:
        return error("يرجى اختيار الدولة")

    if not city or len(city) > 100:
        return error("يرجى إدخال المدينة")
    whatsapp = str(data.get("whatsapp", "")).strip()
    whatsapp = re.sub(r"[\s()\-]", "", whatsapp)

    if not re.fullmatch(r"\+[1-9]\d{6,14}", whatsapp):
        return error("رقم الهاتف الدولي غير صالح")
    dob = str(data.get("dob", "")).strip()

    try:
        birth_date = date.fromisoformat(dob)

        if birth_date > date.today() or birth_date.year < 1900:
            return error("تاريخ الميلاد غير صالح")

    except ValueError:
        return error("يرجى إدخال تاريخ ميلاد صحيح")        

    if not all([name, username, email, password]):
        return error("يرجى تعبئة جميع الحقول")
    if len(name) > 100:
        return error("الاسم طويل جداً")

    if len(email) > 254:
        return error("البريد الإلكتروني طويل جداً")

    if len(password) > 128:
        return error("كلمة المرور طويلة جداً")        

    if account_type not in ("freelancer", "client", "both"):
        return error("اختر نوع الحساب")

    if not re.fullmatch(r"[A-Za-z0-9_.]{3,20}", username):
        return error("اسم المستخدم غير صالح")
    if username.lower().startswith("demo_"):
        return error("اسم المستخدم غير متاح")        

    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        return error("البريد الإلكتروني غير صالح")

    if (
        len(password) < 8
        or not re.search(r"[A-Z]", password)
        or not re.search(r"[a-z]", password)
        or not re.search(r"\d", password)
        or password == username
    ):
        return error("كلمة المرور لا تحقق الشروط")

    try:
        with connect_db() as conn:
            cursor = conn.execute("""
                INSERT INTO users (
                    name, username, email, password,
                    role, account_type, country,
                    city, whatsapp, dob, last_login,
                    last_seen
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                        CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """, (
                name,
                username,
                email,
                generate_password_hash(password),
                "staff",
                account_type,
                country,
                city,
                whatsapp,
                dob
            ))

            uid = cursor.lastrowid
            conn.execute("""
                UPDATE users
                SET commission = 5
                WHERE id = ?
            """, (uid,))

            if data.get("accept_terms") is True:
                conn.execute("""
                    UPDATE users
                    SET terms_version = ?,
                        privacy_version = ?,
                        terms_accepted_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                """, (
                    KW_TERMS_VERSION,
                    KW_TERMS_VERSION,
                    uid
                ))
            avatar = data.get("avatar", "")
            cover = data.get("cover", "")

            if not valid_image(avatar) or not valid_image(cover):
                conn.rollback()
                return error("الصورة غير صالحة أو حجمها كبير")

            conn.execute("""
                UPDATE users
                SET avatar = ?, cover = ?
                WHERE id = ?
            """, (avatar, cover, uid))
            skills = data.get("skills", "")

            if isinstance(skills, list):
                skills = ", ".join(
                    str(skill).strip()
                    for skill in skills
                    if str(skill).strip()
                )

            if not isinstance(skills, str) or len(skills) > 1000:
                conn.rollback()
                return error("المهارات غير صالحة")

            conn.execute("""
                UPDATE users
                SET skills = ?
                WHERE id = ?
            """, (skills.strip(), uid))
            user = conn.execute("""
                SELECT * FROM users WHERE id = ?
            """, (uid,)).fetchone()

            result = public_user(user)

        session.clear()
        session["user_id"] = uid
        import hashlib
        session["auth_version"] = hashlib.sha256(
            user["password"].encode("utf-8")
        ).hexdigest()        

        return jsonify(success=True, user=result), 201

    except sqlite3.IntegrityError:
        return error("اسم المستخدم أو البريد مستخدم مسبقاً", 409)


# =====================================
# LOGIN AND LOGOUT
# =====================================

@app.route("/api/login", methods=["POST"])
def login():
    data = json_data()

    with connect_db() as conn:
        user = conn.execute("""
            SELECT * FROM users WHERE username = ?
        """, (str(data.get("username", "")).strip(),)).fetchone()

        if not user or not check_password_hash(
            user["password"], str(data.get("password", ""))
        ):
            return error("بيانات الدخول غير صحيحة", 401)

        if not user["active"]:
            return error("الحساب موقوف", 403)

        session.clear()
        session["user_id"] = user["id"]
        import hashlib
        session["auth_version"] = hashlib.sha256(
            user["password"].encode("utf-8")
        ).hexdigest()

        conn.execute("""
            UPDATE users
            SET last_login = CURRENT_TIMESTAMP,
                last_seen = CURRENT_TIMESTAMP
            WHERE id = ?
        """, (user["id"],))

        return jsonify(success=True, user=public_user(user))

@app.route("/api/account/change-password", methods=["POST"])
def kw_change_password():
    data = json_data()

    old_password = str(data.get("old_password", ""))
    new_password = str(data.get("new_password", ""))
    confirm_password = str(data.get("confirm_password", ""))

    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        if not check_password_hash(
            user["password"], old_password
        ):
            return error("كلمة المرور الحالية غير صحيحة")

        if new_password != confirm_password:
            return error("كلمتا المرور غير متطابقتين")

        if (
            len(new_password) < 8
            or len(new_password) > 128
            or not re.search(r"[A-Z]", new_password)
            or not re.search(r"[a-z]", new_password)
            or not re.search(r"\d", new_password)
            or new_password == user["username"]
        ):
            return error("كلمة المرور الجديدة لا تحقق الشروط")

        if old_password == new_password:
            return error("اختر كلمة مرور مختلفة")

        conn.execute("""
            UPDATE users
            SET password = ?
            WHERE id = ?
        """, (
            generate_password_hash(new_password),
            user["id"]
        ))

        notify(conn, user["id"], "تم تغيير كلمة مرور حسابك")

    session.clear()

    return jsonify(
        success=True,
        message="تم تغيير كلمة المرور بنجاح"
    )
@app.route("/api/logout", methods=["POST"])
def logout():
    with connect_db() as conn:
        conn.execute("""
            UPDATE users
            SET last_logout = CURRENT_TIMESTAMP,
                last_seen = NULL
            WHERE id = ?
        """, (session.get("user_id"),))

    session.clear()
    return jsonify(success=True)


@app.route("/api/me")
def me():
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        return jsonify(success=True, user=public_user(user))


@app.route("/api/heartbeat", methods=["POST"])
def heartbeat():
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        conn.execute("""
            UPDATE users SET last_seen = CURRENT_TIMESTAMP
            WHERE id = ?
        """, (user["id"],))

        return jsonify(success=True)


# =====================================
# EDIT PERSONAL PROFILE
# =====================================

@app.route("/api/profile", methods=["GET", "PATCH"])
def edit_profile():
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        if request.method == "PATCH":
            data = json_data()

            fields = {
                "name": 100,
                "bio": 2000,
                "skills": 1000,
                "country": 100,
                "city": 100,
                "avatar": 2000000,
                "cover": 2000000
            }

            for field, limit in fields.items():
                if field not in data:
                    continue

                value = data[field]

                if not isinstance(value, str) or len(value) > limit:
                    conn.rollback()
                    return error("البيانات غير صالحة")

                if field in ("avatar", "cover"):
                    if not valid_image(value):
                        conn.rollback()
                        return error("الصورة غير صالحة")

                if field in ("name", "country", "city"):
                    value = value.strip()

                    if not value:
                        conn.rollback()
                        return error("يرجى تعبئة الحقول المطلوبة")
                conn.execute(
                    f"UPDATE users SET {field} = ? WHERE id = ?",
                    (value, user["id"])
                )

            user = current_user(conn)

        return jsonify(success=True, user=public_user(user))


# =====================================
# PUBLIC PROFILES
# =====================================

@app.route("/api/users/<int:uid>")
def user_profile(uid):
    with connect_db() as conn:
        user = conn.execute("""
            SELECT * FROM users
            WHERE id = ? AND active = 1
        """, (uid,)).fetchone()

        if not user:
            return error("المستخدم غير موجود", 404)

        profile = public_user(user)

        projects = conn.execute("""
            SELECT * FROM projects
            WHERE owner_id = ?
            ORDER BY id DESC
        """, (uid,)).fetchall()

        services = conn.execute("""
            SELECT * FROM services
            WHERE owner_id = ?
            ORDER BY id DESC
        """, (uid,)).fetchall()

        portfolio = conn.execute("""
            SELECT * FROM portfolio
            WHERE user_id = ?
            ORDER BY id DESC
        """, (uid,)).fetchall()

        reviews = conn.execute("""
            SELECT r.*, u.name AS reviewer_name
            FROM freelance_reviews r
            JOIN users u ON u.id = r.reviewer_id
            WHERE r.user_id = ?
        """, (uid,)).fetchall()

        profile["rating"] = round(
            sum(r["rating"] for r in reviews) / len(reviews), 2
        ) if reviews else 0

        profile["followers"] = conn.execute("""
            SELECT COUNT(*) FROM followers
            WHERE user_id = ?
        """, (uid,)).fetchone()[0]

        return jsonify(
            success=True,
            user=profile,
            projects=[dict(r) for r in projects],
            services=[dict(r) for r in services],
            portfolio=[dict(r) for r in portfolio],
            reviews=[dict(r) for r in reviews]
        )


# =====================================
# SEARCH USERS
# =====================================

@app.route("/api/users")
def search_users():
    query = request.args.get("q", "").strip()[:100]
    country = request.args.get("country", "").strip()[:100]
    skill = request.args.get("skill", "").strip()[:100]

    with connect_db() as conn:
        rows = conn.execute("""
            SELECT id, name, username, avatar,
                   account_type, bio, skills,
                   country, city, verified, role
            FROM users
            WHERE active = 1
            AND COALESCE(is_demo, 0) = 0
            AND (
                name LIKE ?
                OR username LIKE ?
                OR skills LIKE ?
                OR country LIKE ?
                OR city LIKE ?
            )
            AND (? = '' OR country = ?)
            AND (? = '' OR skills LIKE ?)
            ORDER BY
                CASE WHEN role = 'super_admin' THEN 0 ELSE 1 END,
                verified DESC,
                id DESC
            LIMIT 100
        """, (
            f"%{query}%",
            f"%{query}%",
            f"%{query}%",
            f"%{query}%",
            f"%{query}%",
            country,
            country,
            skill,
            f"%{skill}%"
        )).fetchall()

        result = []

        for row in rows:
            item = dict(row)

            if item["role"] == "super_admin":
                item["name"] = "Abu Kanan"
                item["verified"] = True
                item["official"] = True
            else:
                item["verified"] = bool(item["verified"])
                item["official"] = False

            result.append(item)

        return jsonify(
            success=True,
            users=result
        )

# =====================================
# PROJECTS
# =====================================

@app.route("/api/projects", methods=["GET", "POST"])
def projects():
    with connect_db() as conn:
        user = current_user(conn)

        if request.method == "GET":
            query = request.args.get("q", "")

            rows = conn.execute("""
                SELECT p.*,
                       u.name AS owner_name,
                       u.username AS owner_username,
                       u.avatar AS owner_avatar,

                    (SELECT COUNT(*) FROM offers
                     WHERE project_id = p.id) AS offers_count

                FROM projects p
                JOIN users u ON u.id = p.owner_id
                WHERE u.active = 1
                AND (p.title LIKE ? OR p.description LIKE ?)
                ORDER BY p.id DESC
            """, (
                f"%{query}%",
                f"%{query}%"
            )).fetchall()

            result = []

            for row in rows:
                item = dict(row)
                item["can_edit"] = bool(
                    user and (
                        user["id"] == row["owner_id"]
                        or is_admin(user)
                    )
                )
                result.append(item)

            return jsonify(success=True, projects=result)

        if not user:
            return error("سجل الدخول أولاً", 401)

        if user["account_type"] not in ("client", "both", "admin"):
            return error("هذا الحساب غير مخصص لنشر المشاريع", 403)

        data = json_data()

        try:
            title = str(data.get("title", "")).strip()
            description = str(data.get("description", "")).strip()
            minimum = float(data.get("budget_min", 0))
            maximum = float(data.get("budget_max", 0))
            duration = int(data.get("duration", 0))

            if (
                not title or not description
                or not math.isfinite(minimum)
                or not math.isfinite(maximum)
                or minimum <= 0
                or maximum < minimum
                or duration <= 0
            ):
                raise ValueError()

        except (ValueError, TypeError, OverflowError):
            return error("بيانات المشروع غير صحيحة")

        cursor = conn.execute("""
            INSERT INTO projects (
                owner_id, title, description,
                category, skills, budget_min,
                budget_max, duration
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            user["id"],
            title,
            description,
            str(data.get("category", "")),
            str(data.get("skills", "")),
            minimum,
            maximum,
            duration
        ))

        return jsonify(success=True, id=cursor.lastrowid), 201


# =====================================
# PROJECT DETAILS
# =====================================

@app.route("/api/projects/<int:pid>", methods=["GET", "PUT", "DELETE"])
def project_details(pid):
    with connect_db() as conn:
        user = current_user(conn)

        project = conn.execute("""
            SELECT p.*, u.name AS owner_name,
                   u.username AS owner_username,
                   u.avatar AS owner_avatar
            FROM projects p
            JOIN users u ON u.id = p.owner_id
            WHERE p.id = ?
        """, (pid,)).fetchone()

        if not project:
            return error("المشروع غير موجود", 404)

        allowed = bool(user and (
            user["id"] == project["owner_id"]
            or is_admin(user)
        ))

        if request.method == "GET":
            result = dict(project)
            result["can_edit"] = allowed
            return jsonify(success=True, project=result)

        if not allowed:
            return error("ليس لديك صلاحية", 403)

        if project["status"] != "open":
            return error("لا يمكن تعديل مشروع بدأ تنفيذه", 409)

        if request.method == "DELETE":
            conn.execute(
                "DELETE FROM offers WHERE project_id = ?", (pid,)
            )
            conn.execute(
                "DELETE FROM projects WHERE id = ?", (pid,)
            )
            return jsonify(success=True)

        data = json_data()

        title = str(data.get("title", project["title"])).strip()
        description = str(
            data.get("description", project["description"])
        ).strip()

        if not title or not description:
            return error("البيانات غير صحيحة")

        conn.execute("""
            UPDATE projects
            SET title = ?, description = ?
            WHERE id = ?
        """, (title, description, pid))

        return jsonify(success=True)


# =====================================
# PROJECT OFFERS
# =====================================

@app.route("/api/projects/<int:pid>/offers", methods=["GET", "POST"])
def project_offers(pid):
    with connect_db() as conn:
        user = current_user(conn)

        project = conn.execute("""
            SELECT * FROM projects WHERE id = ?
        """, (pid,)).fetchone()

        if not project:
            return error("المشروع غير موجود", 404)

        if request.method == "POST":
            if not user:
                return error("سجل الدخول أولاً", 401)

            if user["account_type"] not in ("freelancer", "both"):
                return error("هذا الحساب لا يستطيع تقديم العروض", 403)

            if user["id"] == project["owner_id"]:
                return error("لا يمكنك تقديم عرض على مشروعك")

            if project["status"] != "open":
                return error("المشروع مغلق")

            data = json_data()

            try:
                price = float(data.get("price", 0))
                duration = int(data.get("duration", 0))
                description = str(data.get("description", "")).strip()

                if (
                    not math.isfinite(price)
                    or price <= 0
                    or duration <= 0
                    or not description
                ):
                    raise ValueError()

            except (ValueError, TypeError, OverflowError):
                return error("بيانات العرض غير صحيحة")

            image = data.get("image", "")
            link = data.get("link", "")

            if not valid_image(image):
                return error("الصورة غير صالحة")

            if image and not image.startswith((
                "data:image/jpeg;base64,",
                "data:image/png;base64,",
                "data:image/webp;base64,"
            )):
                return error("نوع الصورة غير مدعوم")

            from urllib.parse import urlsplit

            if not isinstance(link, str) or len(link) > 2000:
                return error("الرابط غير صالح")

            link = link.strip()

            if link:
                try:
                    parsed = urlsplit(link)

                    if (
                        parsed.scheme != "https"
                        or not parsed.hostname
                        or parsed.username
                        or parsed.password
                    ):
                        raise ValueError()

                except ValueError:
                    return error("الرابط غير صالح")                

            try:
               conn.execute("""
              INSERT INTO offers (
              project_id, user_id, price,
              duration, description, image, link
              )
             VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (
    pid, user["id"], price,
    duration, description, image, link
))

            except sqlite3.IntegrityError:
                return error("قدمت عرضاً مسبقاً", 409)

            notify(
                conn,
                project["owner_id"],
                f"قدم {user['name']} عرضاً على مشروعك"
            )

        rows = conn.execute("""
            SELECT o.*, u.name AS user_name,
                   u.username, u.avatar
            FROM offers o
            JOIN users u ON u.id = o.user_id
            WHERE o.project_id = ?
            ORDER BY o.id DESC
        """, (pid,)).fetchall()

        return jsonify(
            success=True,
            offers=[dict(r) for r in rows]
        )


# =====================================
# ACCEPT OFFER
# =====================================

@app.route("/api/offers/<int:oid>/accept", methods=["POST"])
def accept_offer(oid):
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        conn.execute("BEGIN IMMEDIATE")

        offer = conn.execute("""
            SELECT o.*, p.owner_id,
                   p.status AS project_status
            FROM offers o
            JOIN projects p ON p.id = o.project_id
            WHERE o.id = ?
        """, (oid,)).fetchone()

        if not offer:
            return error("العرض غير موجود", 404)

        if offer["owner_id"] != user["id"]:
            return error("ليس لديك صلاحية", 403)

        if offer["project_status"] != "open":
            return error("تم اختيار مستقل مسبقاً", 409)

        payment_error = kw_hold_project_payment(conn, offer)
        if payment_error:
            conn.rollback()
            return error(payment_error, 409)
        conn.execute("""
            UPDATE offers SET status = 'rejected'
            WHERE project_id = ?
        """, (offer["project_id"],))

        conn.execute("""
            UPDATE offers SET status = 'accepted'
            WHERE id = ?
        """, (oid,))

        conn.execute("""
            UPDATE projects
            SET status = 'in_progress',
                freelancer_id = ?
            WHERE id = ?
        """, (
            offer["user_id"],
            offer["project_id"]
        ))

        notify(conn, offer["user_id"], "تم قبول عرضك")

        return jsonify(success=True)


# =====================================
# PROJECT DELIVERY
# =====================================

@app.route("/api/projects/<int:pid>/status", methods=["POST"])
def project_status(pid):
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        conn.execute("BEGIN IMMEDIATE")

        project = conn.execute("""
            SELECT * FROM projects WHERE id = ?
        """, (pid,)).fetchone()

        if not project:
            return error("المشروع غير موجود", 404)

        action = json_data().get("action")

        if action == "deliver":
            if (
                user["id"] != project["freelancer_id"]
                or project["status"] != "in_progress"
            ):
                return error("لا يمكنك تسليم هذا المشروع", 403)

            status = "delivered"
            recipient = project["owner_id"]

        elif action == "complete":
            if (
                user["id"] != project["owner_id"]
                or project["status"] != "delivered"
            ):
                return error("لا يمكنك إكمال المشروع", 403)

            payment_error = kw_release_project_payment(conn, pid)

            if payment_error:
                conn.rollback()
                return error(payment_error, 409)

            status = "completed"
            recipient = project["freelancer_id"]

        else:
            return error("العملية غير صحيحة")

        conn.execute("""
            UPDATE projects SET status = ?
            WHERE id = ?
        """, (status, pid))

        notify(conn, recipient, f"تم تحديث حالة المشروع: {status}")

        return jsonify(success=True, status=status)


# =====================================
# SERVICES
# =====================================

@app.route("/api/services", methods=["GET", "POST"])
def services():
    with connect_db() as conn:
        user = current_user(conn)

        if request.method == "GET":
            rows = conn.execute("""
                SELECT s.*, u.name AS owner_name,
                       u.username AS owner_username,
                       u.avatar AS owner_avatar
                FROM services s
                JOIN users u ON u.id = s.owner_id
                WHERE u.active = 1
                ORDER BY s.id DESC
            """).fetchall()

            result = []

            for row in rows:
                item = dict(row)
                item["can_edit"] = bool(user and (
                    user["id"] == row["owner_id"]
                    or is_admin(user)
                ))
                result.append(item)

            return jsonify(success=True, services=result)

        if not user:
            return error("سجل الدخول أولاً", 401)

        if user["account_type"] not in ("freelancer", "both", "admin"):
            return error("هذا الحساب لا يستطيع نشر الخدمات", 403)

        data = json_data()

        try:
            title = str(data.get("title", "")).strip()
            description = str(data.get("description", "")).strip()
            price = float(data.get("price", 0))
            duration = int(data.get("duration", 0))
            image = data.get("image", "")

            if (
                not title or not description
                or not math.isfinite(price)
                or price <= 0 or duration <= 0
                or not valid_image(image)
            ):
                raise ValueError()

        except (ValueError, TypeError, OverflowError):
            return error("بيانات الخدمة غير صحيحة")

        cursor = conn.execute("""
            INSERT INTO services (
                owner_id, title, description,
                category, price, duration, image
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            user["id"], title, description,
            str(data.get("category", "")),
            price, duration, image
        ))

        return jsonify(success=True, id=cursor.lastrowid), 201


@app.route("/api/services/<int:sid>", methods=["PUT", "DELETE"])
def manage_service(sid):
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        conn.execute("BEGIN IMMEDIATE")

        service = conn.execute("""
            SELECT * FROM services WHERE id = ?
        """, (sid,)).fetchone()

        if not service:
            return error("الخدمة غير موجودة", 404)

        if service["owner_id"] != user["id"] and not is_admin(user):
            return error("ليس لديك صلاحية", 403)

        active_orders = conn.execute("""
            SELECT COUNT(*)
            FROM service_orders
            WHERE service_id = ?
            AND status IN ('in_progress', 'delivered')
        """, (sid,)).fetchone()[0]

        if active_orders > 0:
            return error(
                "لا يمكن تعديل أو حذف الخدمة أثناء تنفيذ طلب قائم",
                409
            )

        if request.method == "DELETE":
            conn.execute(
                "DELETE FROM services WHERE id = ?", (sid,)
            )
            return jsonify(success=True)

        data = json_data()

        title = str(
            data.get("title", service["title"])
        ).strip()

        description = str(
            data.get("description", service["description"])
        ).strip()

        if not title or not description:
            return error("البيانات غير صحيحة")

        conn.execute("""
            UPDATE services
            SET title = ?, description = ?
            WHERE id = ?
        """, (title, description, sid))

        return jsonify(success=True)


# =====================================
# PRIVATE CHAT
# =====================================

@app.route("/api/messages/<int:uid>", methods=["GET", "POST"])
def messages(uid):
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        me = user["id"]

        if me == uid:
            return error("لا يمكنك مراسلة نفسك")

        receiver = conn.execute("""
            SELECT id, name, avatar
            FROM users WHERE id = ? AND active = 1
        """, (uid,)).fetchone()

        if not receiver:
            return error("المستخدم غير موجود", 404)

        if request.method == "POST":
            message = str(json_data().get("message", "")).strip()

            if not message or len(message) > 4000:
                return error("الرسالة غير صالحة")

            conn.execute("""
                INSERT INTO messages (
                    sender_id, receiver_id, message
                )
                VALUES (?, ?, ?)
            """, (me, uid, message))

            notify(conn, uid, f"رسالة جديدة من {user['name']}")

        conn.execute("""
            UPDATE messages SET is_read = 1
            WHERE sender_id = ? AND receiver_id = ?
        """, (uid, me))

        rows = conn.execute("""
            SELECT * FROM messages
            WHERE
                (sender_id = ? AND receiver_id = ?)
                OR
                (sender_id = ? AND receiver_id = ?)
            ORDER BY id ASC
        """, (me, uid, uid, me)).fetchall()

        return jsonify(
            success=True,
            receiver=dict(receiver),
            messages=[dict(r) for r in rows]
        )

@app.route("/api/conversations")
def conversations():
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        me = user["id"]

        rows = conn.execute("""
            SELECT u.id, u.name, u.username, u.avatar,
                   u.verified, u.role, u.last_seen,

                (SELECT COUNT(*) FROM messages m
                 WHERE m.sender_id = u.id
                 AND m.receiver_id = ?
                 AND m.is_read = 0) AS unread,

                m.message AS last_message,
                m.created_at AS last_message_at

            FROM users u

            JOIN messages m ON m.id = (
                SELECT MAX(id)
                FROM messages
                WHERE
                    (sender_id = u.id AND receiver_id = ?)
                    OR
                    (sender_id = ? AND receiver_id = u.id)
            )

            WHERE u.id != ?
            AND u.active = 1
            AND COALESCE(u.is_demo, 0) = 0

            ORDER BY m.id DESC
        """, (me, me, me, me)).fetchall()

        result = []

        for row in rows:
            item = dict(row)

            if item["role"] == "super_admin":
                item["name"] = "Abu Kanan"
                item["verified"] = True

            result.append(item)

        return jsonify(
            success=True,
            users=result
        )
# =====================================
# PORTFOLIO
# =====================================

@app.route("/api/portfolio", methods=["POST"])
def add_portfolio():
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        data = json_data()

        title = str(data.get("title", "")).strip()
        image = data.get("image", "")
        link = str(data.get("link", ""))

        if not title or not valid_image(image):
            return error("بيانات العمل غير صحيحة")

        if link and not link.startswith("https://"):
            return error("الرابط غير صالح")

        cursor = conn.execute("""
            INSERT INTO portfolio (
                user_id, title, description, image, link
            )
            VALUES (?, ?, ?, ?, ?)
        """, (
            user["id"],
            title,
            str(data.get("description", "")),
            image,
            link
        ))

        return jsonify(success=True, id=cursor.lastrowid), 201


# =====================================
# FOLLOW USERS
# =====================================

@app.route("/api/users/<int:uid>/follow", methods=["POST"])
def follow_user(uid):
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        if user["id"] == uid:
            return error("لا يمكنك متابعة نفسك")

        target = conn.execute("""
            SELECT id FROM users WHERE id = ? AND active = 1
        """, (uid,)).fetchone()

        if not target:
            return error("المستخدم غير موجود", 404)

        conn.execute("BEGIN IMMEDIATE")

        exists = conn.execute("""
            SELECT 1 FROM followers
            WHERE follower_id = ? AND user_id = ?
        """, (user["id"], uid)).fetchone()

        if exists:
            conn.execute("""
                DELETE FROM followers
                WHERE follower_id = ? AND user_id = ?
            """, (user["id"], uid))

        else:
            conn.execute("""
                INSERT INTO followers (follower_id, user_id)
                VALUES (?, ?)
            """, (user["id"], uid))

            notify(conn, uid, f"بدأ {user['name']} بمتابعتك")

        return jsonify(success=True, following=not bool(exists))


# =====================================
# RATINGS
# =====================================

@app.route("/api/projects/<int:pid>/review", methods=["POST"])
def review_project(pid):
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        project = conn.execute("""
            SELECT * FROM projects WHERE id = ?
        """, (pid,)).fetchone()

        if not project or project["status"] != "completed":
            return error("يجب إكمال المشروع قبل التقييم")

        if user["id"] == project["owner_id"]:
            target = project["freelancer_id"]

        elif user["id"] == project["freelancer_id"]:
            target = project["owner_id"]

        else:
            return error("ليس لديك صلاحية التقييم", 403)

        data = json_data()
        rating = data.get("rating")
        comment = str(data.get("comment", ""))

        if type(rating) is not int or not 1 <= rating <= 5:
            return error("اختر تقييماً من 1 إلى 5")

        if len(comment) > 2000:
            return error("التعليق طويل جداً")

        conn.execute("""
            INSERT INTO freelance_reviews (
                project_id, reviewer_id,
                user_id, rating, comment
            )
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(project_id, reviewer_id)
            DO UPDATE SET
                rating = excluded.rating,
                comment = excluded.comment
        """, (
            pid, user["id"], target,
            rating, comment
        ))

        return jsonify(success=True)


# =====================================
# NOTIFICATIONS
# =====================================

@app.route("/api/notifications", methods=["GET", "PATCH"])
def notifications():
    with connect_db() as conn:
        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        if request.method == "PATCH":
            conn.execute("""
                UPDATE notifications SET is_read = 1
                WHERE user_id = ?
            """, (user["id"],))

        rows = conn.execute("""
            SELECT * FROM notifications
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT 100
        """, (user["id"],)).fetchall()

        return jsonify(
            success=True,
            notifications=[dict(r) for r in rows]
        )


# =====================================
# ADMIN DASHBOARD
# =====================================

@app.route("/api/admin/stats")
def admin_stats():
    with connect_db() as conn:
        user = current_user(conn)

        if not is_admin(user):
            return error("غير مصرح لك", 403)

        users = conn.execute("""
            SELECT id, name, username, email,
                   account_type, country, city,
                   whatsapp, commission, active,
                   last_login, last_logout, last_seen
            FROM users
            ORDER BY id DESC
        """).fetchall()

        return jsonify(
            success=True,
            total=len(users),
            freelancers=conn.execute("""
                SELECT COUNT(*) FROM users
                WHERE account_type IN ('freelancer', 'both')
            """).fetchone()[0],
            clients=conn.execute("""
                SELECT COUNT(*) FROM users
                WHERE account_type IN ('client', 'both')
            """).fetchone()[0],
            projects=conn.execute("""
                SELECT COUNT(*) FROM projects
            """).fetchone()[0],
            services=conn.execute("""
                SELECT COUNT(*) FROM services
            """).fetchone()[0],
            online=conn.execute("""
                SELECT COUNT(*) FROM users
                WHERE active = 1
                AND last_seen >= datetime('now', '-60 seconds')
            """).fetchone()[0],
            users=[dict(r) for r in users]
        )


@app.route("/api/admin/users/<int:uid>", methods=["PATCH"])
def admin_manage_user(uid):
    with connect_db() as conn:
        admin = current_user(conn)

        if not is_admin(admin):
            return error("غير مصرح لك", 403)

        user = conn.execute("""
            SELECT * FROM users WHERE id = ?
        """, (uid,)).fetchone()

        if not user:
            return error("المستخدم غير موجود", 404)

        if is_admin(user):
            return error("لا يمكن تعديل حساب المدير العام", 403)

        data = json_data()
        action = data.get("action")

        if action == "toggle":
            conn.execute("""
                UPDATE users
                SET active = ?, last_seen = NULL
                WHERE id = ?
            """, (0 if user["active"] else 1, uid))

        elif action == "commission":
            try:
                value = float(data.get("value"))

                if not math.isfinite(value) or not 0 <= value <= 100:
                    raise ValueError()

            except (ValueError, TypeError, OverflowError):
                return error("العمولة غير صحيحة")

            conn.execute("""
                UPDATE users SET commission = ?
                WHERE id = ?
            """, (value, uid))

        elif action == "password":
            password = str(data.get("value", ""))

            if (
                len(password) < 8
                or not re.search(r"[A-Z]", password)
                or not re.search(r"[a-z]", password)
                or not re.search(r"\d", password)
                or password == user["username"]
            ):
                return error("كلمة المرور ضعيفة")

            conn.execute("""
                UPDATE users SET password = ?
                WHERE id = ?
            """, (generate_password_hash(password), uid))

        else:
            return error("العملية غير صحيحة")

        return jsonify(success=True)


# =====================================
# RUN SERVER
# =====================================





# ==========================================
# Abu Kanan - Advanced Administration
# ==========================================

import shutil
import click

from datetime import datetime
from werkzeug.security import generate_password_hash


# ==========================================
# Database Connection
# ==========================================

def advanced_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


# ==========================================
# Database Backup
# ==========================================

def backup_database():

    backup_folder = DB_PATH.parent / "backups"
    backup_folder.mkdir(exist_ok=True)

    date = datetime.now().strftime("%Y%m%d_%H%M%S")

    backup_path = backup_folder / f"database_{date}.db"

    with sqlite3.connect(DB_PATH) as source:
        with sqlite3.connect(backup_path) as target:
            source.backup(target)

    return backup_path


# ==========================================
# Advanced Database Columns
# ==========================================

def advanced_init():

    with advanced_db() as conn:

        columns = [
            row["name"]
            for row in conn.execute(
                "PRAGMA table_info(users)"
            )
        ]

        new_columns = {
            "is_demo": "INTEGER DEFAULT 0",
            "profile_completed": "INTEGER DEFAULT 0"
        }

        for name, definition in new_columns.items():

            if name not in columns:

                conn.execute(
                    f"ALTER TABLE users ADD COLUMN {name} {definition}"
                )

        conn.commit()


# ==========================================
# Reset Platform - Keep Admin
# ==========================================

@app.cli.command("reset-platform")
def reset_platform():
    click.echo("Platform reset is disabled.")
    return    

    init_db()
    advanced_init()

    with advanced_db() as conn:

        manager = conn.execute("""
            SELECT id, username, role
            FROM users
            WHERE username = ?
        """, ("0101",)).fetchone()

        if not manager:

            click.echo(
                "Admin account 0101 was not found."
            )

            return

        if manager["role"] not in ("admin", "super_admin"):

            click.echo(
                "Account 0101 is not an administrator."
            )

            return

        admin_id = manager["id"]

    click.confirm(
        "Delete all other users, projects and messages?",
        abort=True
    )

    backup = backup_database()

    with advanced_db() as conn:

        tables = [
    "freelance_reviews",
    "notifications",
    "followers",
    "messages",
    "offers",
    "portfolio",
    "services",
    "projects",
    "comments",
    "product_likes",
    "product_views",
    "product_ratings",
    "seller_ratings",
    "support_tickets",
    "activity",
    "products",
    "customers"
        ]

        for table in tables:

            conn.execute(
                f"DELETE FROM {table}"
            )

        conn.execute("""
            DELETE FROM users
            WHERE id != ?
        """, (admin_id,))

        conn.commit()

    click.echo("Database cleaned successfully.")
    click.echo("Admin account preserved.")
    click.echo(f"Backup: {backup}")


# ==========================================
# Demo Users
# ==========================================

DEMO_USERS = [

    (
        "أحمد خالد",
        "demo_ahmed",
        "فلسطين",
        "غزة",
        "freelancer",
        "مطور مواقع وتطبيقات ويب",
        "HTML, CSS, JavaScript, Python"
    ),

    (
        "سارة محمود",
        "demo_sara",
        "الأردن",
        "عمان",
        "freelancer",
        "مصممة جرافيك وواجهات مستخدم",
        "Photoshop, Figma, UI/UX"
    ),

    (
        "محمد علي",
        "demo_mohamed",
        "مصر",
        "القاهرة",
        "both",
        "مطور برمجيات وصاحب مشاريع",
        "Python, Flask, SQL"
    ),

    (
        "عمر حسن",
        "demo_omar",
        "السعودية",
        "الرياض",
        "client",
        "صاحب شركة تسويق رقمي",
        "Marketing, Management"
    ),

    (
        "نور إبراهيم",
        "demo_nour",
        "فلسطين",
        "رام الله",
        "freelancer",
        "كاتبة محتوى ومترجمة",
        "Translation, Content Writing"
    ),

    (
        "يوسف سمير",
        "demo_yousef",
        "الإمارات",
        "دبي",
        "client",
        "رائد أعمال في التجارة الإلكترونية",
        "E-commerce, Business"
    ),

    (
        "ريم عبدالله",
        "demo_reem",
        "السعودية",
        "جدة",
        "freelancer",
        "متخصصة في تحليل البيانات",
        "Excel, Power BI, SQL"
    ),

    (
        "خالد أحمد",
        "demo_khaled",
        "مصر",
        "الإسكندرية",
        "freelancer",
        "مطور تطبيقات ومواقع إلكترونية",
        "React, JavaScript, Node.js"
    ),

    (
        "ليان مصطفى",
        "demo_layan",
        "الأردن",
        "عمان",
        "both",
        "مصممة هويات بصرية",
        "Branding, Illustrator, Figma"
    ),

    (
        "علي سامي",
        "demo_ali",
        "قطر",
        "الدوحة",
        "client",
        "مدير مشاريع تقنية",
        "Project Management"
    )

]


# ==========================================
# Demo Projects
# ==========================================

DEMO_USERS.extend([
    ("آدم محمود", "demo_adam", "فلسطين", "غزة", "freelancer", "مطور ويب", "HTML, CSS, JavaScript"),
    ("مريم أحمد", "demo_mariam", "مصر", "القاهرة", "freelancer", "مصممة جرافيك", "Figma, Photoshop"),
    ("كريم حسن", "demo_karim", "الأردن", "عمان", "freelancer", "مطور Python", "Python, Flask"),
    ("جنى خالد", "demo_jana", "لبنان", "بيروت", "freelancer", "مترجمة", "Arabic, English, French"),
    ("زين محمد", "demo_zain", "السعودية", "الرياض", "freelancer", "مطور تطبيقات", "Flutter, Dart"),
    ("هدى علي", "demo_huda", "المغرب", "الرباط", "freelancer", "كاتبة محتوى", "SEO, Writing"),
    ("إياد سامي", "demo_eyad", "تونس", "تونس", "freelancer", "محلل بيانات", "Excel, SQL"),
    ("ملك إبراهيم", "demo_malak", "مصر", "القاهرة", "freelancer", "مصممة واجهات", "UI/UX, Figma"),
    ("ريان يوسف", "demo_rayan", "الجزائر", "الجزائر", "freelancer", "مطور برمجيات", "Java, Python"),
    ("تالا محمود", "demo_tala", "فلسطين", "نابلس", "freelancer", "مسوقة رقمية", "Marketing, SEO"),
    ("حسن عادل", "demo_hassan", "العراق", "بغداد", "freelancer", "مطور مواقع", "WordPress, PHP"),
    ("دانا عمر", "demo_dana", "الأردن", "عمان", "freelancer", "مصممة فيديو", "Premiere, Animation"),
    ("James Wilson", "demo_james", "United Kingdom", "London", "freelancer", "Web Developer", "React, TypeScript"),
    ("Emma Martin", "demo_emma", "France", "Paris", "freelancer", "Graphic Designer", "Illustrator, Figma"),
    ("Alex Brown", "demo_alex", "Canada", "Toronto", "freelancer", "Software Developer", "Python, SQL"),
    ("David Miller", "demo_david", "USA", "New York", "client", "Business Owner", "Business"),
    ("أحمد منصور", "demo_mansour", "الإمارات", "دبي", "client", "صاحب شركة", "Management"),
    ("Sofia Garcia", "demo_sofia", "Spain", "Madrid", "both", "Designer", "Design, Marketing"),
    ("Ali Yilmaz", "demo_yilmaz", "Turkey", "Istanbul", "both", "Web Developer", "JavaScript, React"),
    ("لينا أحمد", "demo_lina", "فلسطين", "غزة", "both", "مطورة ومصممة", "Python, HTML, CSS")
])

DEMO_PROJECTS = [

    (
        "demo_omar",
        "تصميم متجر إلكتروني احترافي",
        "أبحث عن مطور لإنشاء متجر إلكتروني متجاوب مع الجوال والحاسوب.",
        "برمجة وتطوير",
        "HTML, CSS, JavaScript",
        150, 300, 7
    ),

    (
        "demo_yousef",
        "تصميم شعار وهوية بصرية",
        "أحتاج إلى تصميم شعار وهوية بصرية متكاملة لشركة جديدة.",
        "تصميم",
        "Photoshop, Illustrator",
        50, 150, 4
    ),

    (
        "demo_ali",
        "إنشاء لوحة معلومات Excel",
        "إنشاء Dashboard تفاعلية لمتابعة المبيعات والمخزون.",
        "تحليل البيانات",
        "Excel, Power Query",
        100, 250, 5
    ),

    (
        "demo_mohamed",
        "تطوير موقع شركة باستخدام Python",
        "أبحث عن مطور لإنشاء موقع شركة مع لوحة إدارة وقاعدة بيانات.",
        "برمجة وتطوير",
        "Python, Flask, SQLite",
        200, 500, 14
    ),

    (
        "demo_omar",
        "إدارة حسابات التواصل الاجتماعي",
        "إدارة الحسابات وكتابة المحتوى وتصميم المنشورات.",
        "تسويق",
        "Marketing, Social Media",
        100, 300, 30
    ),

    (
        "demo_yousef",
        "ترجمة محتوى من الإنجليزية إلى العربية",
        "ترجمة مجموعة مقالات ووثائق باللغة الإنجليزية.",
        "كتابة وترجمة",
        "English, Arabic",
        30, 100, 3
    ),

    (
        "demo_ali",
        "تصميم تطبيق للهواتف الذكية",
        "تصميم واجهات تطبيق احترافي باستخدام Figma.",
        "تصميم",
        "Figma, UI/UX",
        150, 400, 10
    ),

    (
        "demo_layan",
        "إنشاء صفحة هبوط تسويقية",
        "تصميم صفحة هبوط سريعة ومتجاوبة لعرض خدمات الشركة.",
        "برمجة وتطوير",
        "HTML, CSS, JavaScript",
        50, 150, 3
    )

]


# ==========================================
# Create Demo Data
# ==========================================

DEMO_CATEGORIES = [
    ("تطوير متجر إلكتروني", "برمجة وتطوير", "HTML, CSS, JavaScript"),
    ("تصميم هوية بصرية", "تصميم", "Figma, Photoshop"),
    ("تطوير تطبيق جوال", "برمجة وتطوير", "Flutter, Dart"),
    ("تحليل بيانات المبيعات", "تحليل البيانات", "Python, Excel, SQL"),
    ("إدارة حملة إعلانية", "تسويق", "Marketing, SEO"),
    ("ترجمة مستندات", "كتابة وترجمة", "Arabic, English"),
    ("تطوير نظام إدارة", "برمجة وتطوير", "Python, Flask, SQLite"),
    ("تصميم فيديو إعلاني", "مونتاج", "Premiere, Animation"),
    ("تصميم واجهات مستخدم", "تصميم", "UI/UX, Figma"),
    ("إنشاء موقع شركة", "برمجة وتطوير", "React, JavaScript")
]

DEMO_CLIENTS = [
    user[1]
    for user in DEMO_USERS
    if user[4] in ("client", "both")
]

for i in range(len(DEMO_PROJECTS), 45):
    title, category, skills = DEMO_CATEGORIES[
        i % len(DEMO_CATEGORIES)
    ]

    DEMO_PROJECTS.append((
        DEMO_CLIENTS[i % len(DEMO_CLIENTS)],
        f"{title} - نموذج {i + 1}",
        "مشروع تجريبي لاختبار وظائف منصة KananWork.",
        category,
        skills,
        50 + (i % 10) * 25,
        150 + (i % 10) * 50,
        3 + (i % 18)
    ))

@app.cli.command("seed-demo")
def seed_demo():
    click.echo("Demo mode is disabled.")
    return

    import secrets

    init_db()
    advanced_init()

    with advanced_db() as conn:

        for user in DEMO_USERS:

            name, username, country, city, account, bio, skills = user

            existing = conn.execute("""
                SELECT id, is_demo
                FROM users
                WHERE username = ?
            """, (username,)).fetchone()

            if existing:

                if not existing["is_demo"]:

                    raise click.ClickException(
                        f"Username conflict: {username}"
                    )

                continue

            password = generate_password_hash(
                secrets.token_urlsafe(32)
            )

            conn.execute("""
                INSERT INTO users (
                    name,
                    username,
                    email,
                    password,
                    role,
                    account_type,
                    country,
                    city,
                    whatsapp,
                    bio,
                    skills,
                    commission,
                    active,
                    is_demo,
                    profile_completed
                )
                VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?, ?
                )
            """, (
                name + " (تجريبي)",
                username,
                username + "@example.com",
                password,
                "staff",
                account,
                country,
                city,
                "",
                bio + " - حساب تجريبي",
                skills,
                5,
                1,
                1,
                1
            ))

        users = conn.execute("""
            SELECT id, username, account_type
            FROM users
            WHERE is_demo = 1
        """).fetchall()

        user_ids = {
            user["username"]: user["id"]
            for user in users
        }

        freelancers = [
            user["id"]
            for user in users
            if user["account_type"] in (
                "freelancer", "both"
            )
        ]

        for project in DEMO_PROJECTS:

            (
                username,
                title,
                description,
                category,
                skills,
                budget_min,
                budget_max,
                duration
            ) = project

            owner_id = user_ids[username]

            title = "[تجريبي] " + title

            existing = conn.execute("""
                SELECT id
                FROM projects
                WHERE owner_id = ?
                AND title = ?
            """, (
                owner_id,
                title
            )).fetchone()

            if existing:

                project_id = existing["id"]

            else:

                cursor = conn.execute("""
                    INSERT INTO projects (
                        owner_id,
                        title,
                        description,
                        category,
                        skills,
                        budget_min,
                        budget_max,
                        duration,
                        status
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    owner_id,
                    title,
                    description,
                    category,
                    skills,
                    budget_min,
                    budget_max,
                    duration,
                    "open"
                ))

                project_id = cursor.lastrowid

            # Add sample offers

            candidates = [
                uid for uid in freelancers
                if uid != owner_id
            ]

            for index, freelancer_id in enumerate(
                candidates[:4]
            ):

                price = round(
                    budget_min +
                    (budget_max - budget_min)
                    * index / 4,
                    2
                )

                conn.execute("""
                    INSERT OR IGNORE INTO offers (
                        project_id,
                        user_id,
                        price,
                        duration,
                        description,
                        status
                    )
                    VALUES (?, ?, ?, ?, ?, ?)
                """, (
                    project_id,
                    freelancer_id,
                    price,
                    duration,
                    "عرض تجريبي: يمكنني تنفيذ المشروع "
                    "باحترافية والالتزام بالموعد المحدد.",
                    "pending"
                ))

        # Completed demo projects and reviews

        completed_projects = conn.execute("""
            SELECT p.id, p.owner_id
            FROM projects p
            JOIN users u ON u.id = p.owner_id
            WHERE u.is_demo = 1
            AND p.title LIKE '[تجريبي]%'
            ORDER BY p.id
            LIMIT 25
        """).fetchall()

        for index, project in enumerate(completed_projects):

            pid = project["id"]
            owner_id = project["owner_id"]

            offer = conn.execute("""
                SELECT o.id, o.user_id
                FROM offers o
                JOIN users u ON u.id = o.user_id
                WHERE o.project_id = ?
                AND u.is_demo = 1
                AND o.user_id != ?
                ORDER BY o.id
                LIMIT 1
            """, (pid, owner_id)).fetchone()

            if not offer:
                continue

            freelancer_id = offer["user_id"]

            conn.execute("""
                UPDATE projects
                SET status = 'completed',
                    freelancer_id = ?
                WHERE id = ?
            """, (freelancer_id, pid))

            conn.execute("""
                UPDATE offers
                SET status = 'rejected'
                WHERE project_id = ?
            """, (pid,))

            conn.execute("""
                UPDATE offers
                SET status = 'accepted'
                WHERE id = ?
            """, (offer["id"],))

            conn.execute("""
                INSERT OR IGNORE INTO freelance_reviews
                (project_id, reviewer_id, user_id,
                 rating, comment)
                VALUES (?, ?, ?, ?, ?)
            """, (
                pid,
                owner_id,
                freelancer_id,
                4 + index % 2,
                "تقييم تجريبي: عمل ممتاز والتزام بالموعد."
            ))

            if index < 20:
                conn.execute("""
                    INSERT OR IGNORE INTO freelance_reviews
                    (project_id, reviewer_id, user_id,
                     rating, comment)
                    VALUES (?, ?, ?, ?, ?)
                """, (
                    pid,
                    freelancer_id,
                    owner_id,
                    5,
                    "تقييم تجريبي: تعامل محترم وواضح."
                ))


        # Demo chat messages

        demo_members = conn.execute("""
            SELECT id FROM users
            WHERE is_demo = 1
            AND active = 1
            ORDER BY id
        """).fetchall()

        demo_messages = [
            "مرحباً، هل يمكنك تنفيذ المشروع؟",
            "أهلاً بك، نعم بالتأكيد.",
            "كم تحتاج من الوقت لإنهاء العمل؟",
            "يمكنني تسليم العمل خلال ثلاثة أيام.",
            "ممتاز، هل يمكنك إرسال نموذج؟",
            "بالتأكيد، سأجهز النموذج الأولي.",
            "شكراً لك على سرعة الرد.",
            "تم الانتهاء من المرحلة الأولى.",
            "العمل ممتاز، شكراً لك.",
            "سعدت بالتعامل معك."
        ]

        if len(demo_members) >= 2:

            for i in range(300):

                sender = demo_members[
                    (i // 10 + i % 2) % len(demo_members)
                ]["id"]

                receiver = demo_members[
                    (i // 10 + 1 - i % 2) % len(demo_members)
                ]["id"]

                message = (
                    f"[تجريبي #{i + 1}] "
                    + demo_messages[i % len(demo_messages)]
                )

                conn.execute("""
                    INSERT INTO messages (
                        sender_id,
                        receiver_id,
                        message,
                        is_read
                    )
                    SELECT ?, ?, ?, ?
                    WHERE NOT EXISTS (
                        SELECT 1 FROM messages
                        WHERE sender_id = ?
                        AND receiver_id = ?
                        AND message = ?
                    )
                """, (
                    sender,
                    receiver,
                    message,
                    0 if i % 5 == 0 else 1,
                    sender,
                    receiver,
                    message
                ))


        # Demo services

        services = [

            (
                "demo_ahmed",
                "تصميم موقع إلكتروني متجاوب",
                "برمجة وتطوير",
                50,
                3
            ),

            (
                "demo_sara",
                "تصميم شعار احترافي",
                "تصميم",
                25,
                2
            ),

            (
                "demo_nour",
                "ترجمة 1000 كلمة",
                "كتابة وترجمة",
                15,
                2
            ),

            (
                "demo_reem",
                "إنشاء Excel Dashboard",
                "تحليل البيانات",
                60,
                4
            ),

            (
                "demo_khaled",
                "برمجة صفحة هبوط",
                "برمجة وتطوير",
                40,
                3
            ),

            (
                "demo_layan",
                "تصميم واجهات تطبيق",
                "تصميم",
                100,
                5
            )

        ]

        demo_service_types = [
            ("تصميم موقع إلكتروني", "برمجة وتطوير", 50, 3),
            ("تصميم شعار احترافي", "تصميم", 25, 2),
            ("تطوير تطبيق جوال", "برمجة وتطوير", 150, 7),
            ("ترجمة المقالات", "كتابة وترجمة", 20, 2),
            ("تحليل البيانات", "تحليل البيانات", 60, 4),
            ("إدارة مواقع التواصل", "تسويق", 80, 7),
            ("تصميم فيديو إعلاني", "مونتاج", 45, 3),
            ("إنشاء متجر إلكتروني", "برمجة وتطوير", 120, 5),
            ("تصميم واجهات UI/UX", "تصميم", 75, 4),
            ("تحسين محركات البحث", "تسويق", 50, 5)
        ]

        demo_sellers = [
            user[1]
            for user in DEMO_USERS
            if user[4] in ("freelancer", "both")
        ]

        for i in range(len(services), 60):
            title, category, price, duration = (
                demo_service_types[i % len(demo_service_types)]
            )

            services.append((
                demo_sellers[i % len(demo_sellers)],
                f"{title} - نموذج {i + 1}",
                category,
                price + (i % 5) * 10,
                duration
            ))

        for username, title, category, price, duration in services:

            owner_id = user_ids[username]

            title = "[تجريبي] " + title

            existing = conn.execute("""
                SELECT id
                FROM services
                WHERE owner_id = ?
                AND title = ?
            """, (
                owner_id,
                title
            )).fetchone()

            if not existing:

                conn.execute("""
                    INSERT INTO services (
                        owner_id,
                        title,
                        description,
                        category,
                        price,
                        duration,
                        image
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (
                    owner_id,
                    title,
                    "هذه خدمة تجريبية لاختبار المنصة.",
                    category,
                    price,
                    duration,
                    ""
                ))

        conn.commit()

    click.echo("Demo data added successfully.")


# ==========================================
# Advanced Admin Permissions
# ==========================================
def advanced_current_user():
    with connect_db() as conn:
        user = current_user(conn)
        return dict(user) if user else None

def advanced_is_admin(user):

    return bool(
        user and user["role"] in (
            "admin",
            "super_admin"
        )
    )


# ==========================================
# Advanced Admin Dashboard
# ==========================================

@app.route("/api/admin/overview", methods=["GET"])
def advanced_admin_overview():

    user = advanced_current_user()

    if not advanced_is_admin(user):

        return jsonify({
            "success": False,
            "message": "ليس لديك صلاحية"
        }), 403

    advanced_init()

    with advanced_db() as conn:

        stats = {}

        tables = [
            "users",
            "projects",
            "offers",
            "services",
            "messages",
            "freelance_reviews",
            "portfolio",
            "followers"
        ]

        for table in tables:

            stats[table] = conn.execute(
                f"SELECT COUNT(*) FROM {table}"
            ).fetchone()[0]

        stats["real_users"] = conn.execute("""
            SELECT COUNT(*)
            FROM users
            WHERE is_demo = 0
        """).fetchone()[0]

        stats["demo_users"] = conn.execute("""
            SELECT COUNT(*)
            FROM users
            WHERE is_demo = 1
        """).fetchone()[0]

        stats["freelancers"] = conn.execute("""
            SELECT COUNT(*)
            FROM users
            WHERE account_type IN ('freelancer', 'both')
        """).fetchone()[0]

        stats["clients"] = conn.execute("""
            SELECT COUNT(*)
            FROM users
            WHERE account_type IN ('client', 'both')
        """).fetchone()[0]

        stats["active_users"] = conn.execute("""
            SELECT COUNT(*)
            FROM users
            WHERE active = 1
        """).fetchone()[0]

        stats["suspended_users"] = conn.execute("""
            SELECT COUNT(*)
            FROM users
            WHERE active = 0
        """).fetchone()[0]

        stats["open_projects"] = conn.execute("""
            SELECT COUNT(*)
            FROM projects
            WHERE status = 'open'
        """).fetchone()[0]

        stats["completed_projects"] = conn.execute("""
            SELECT COUNT(*)
            FROM projects
            WHERE status = 'completed'
        """).fetchone()[0]

        stats["running_projects"] = conn.execute("""
            SELECT COUNT(*)
            FROM projects
            WHERE status = 'in_progress'
        """).fetchone()[0]

        stats["pending_offers"] = conn.execute("""
            SELECT COUNT(*)
            FROM offers
            WHERE status = 'pending'
        """).fetchone()[0]

        stats["accepted_offers"] = conn.execute("""
            SELECT COUNT(*)
            FROM offers
            WHERE status = 'accepted'
        """).fetchone()[0]

        stats["online"] = conn.execute("""
            SELECT COUNT(*)
            FROM users
            WHERE active = 1
            AND is_demo = 0
            AND datetime(last_seen) >=
                datetime('now', '-2 minutes')
        """).fetchone()[0]

        users = conn.execute("""
            SELECT
                id,
                name,
                username,
                email,
                role,
                account_type,
                country,
                city,
                whatsapp,
                dob,
                avatar,
                bio,
                skills,
                commission,
                active,
                is_demo,
                last_login,
                last_logout,
                last_seen,
                created_at
            FROM users
            ORDER BY id DESC
        """).fetchall()

        projects = conn.execute("""
            SELECT
                p.*,
                u.name AS owner_name,
                u.username AS owner_username
            FROM projects p
            JOIN users u ON u.id = p.owner_id
            ORDER BY p.id DESC
        """).fetchall()

        offers = conn.execute("""
            SELECT
                o.*,
                u.name AS user_name,
                u.username,
                p.title AS project_title
            FROM offers o
            JOIN users u ON u.id = o.user_id
            JOIN projects p ON p.id = o.project_id
            ORDER BY o.id DESC
        """).fetchall()

        services = conn.execute("""
            SELECT
                s.*,
                u.name AS owner_name
            FROM services s
            JOIN users u ON u.id = s.owner_id
            ORDER BY s.id DESC
        """).fetchall()

        return jsonify({
            "success": True,
            "stats": stats,
            "users": [dict(u) for u in users],
            "projects": [dict(p) for p in projects],
            "offers": [dict(o) for o in offers],
            "services": [dict(s) for s in services]
        })


# ==========================================
# Admin Can Submit Offers
# ==========================================

@app.route(
    "/api/admin/projects/<int:project_id>/offer",
    methods=["POST"]
)
def advanced_admin_offer(project_id):

    user = advanced_current_user()

    if not advanced_is_admin(user):

        return jsonify({
            "success": False,
            "message": "ليس لديك صلاحية"
        }), 403

    data = request.get_json(silent=True) or {}

    try:

        price = float(data.get("price", 0))
        duration = int(data.get("duration", 0))

    except (ValueError, TypeError, OverflowError):

        return jsonify({
            "success": False,
            "message": "بيانات العرض غير صحيحة"
        }), 400

    description = str(
        data.get("description", "")
    ).strip()

    if not (
        0 < price <= 1000000
        and 0 < duration <= 3650
        and 1 <= len(description) <= 10000
    ):

        return jsonify({
            "success": False,
            "message": "أكمل بيانات العرض بشكل صحيح"
        }), 400

    with advanced_db() as conn:

        conn.execute("BEGIN IMMEDIATE")

        project = conn.execute("""
            SELECT *
            FROM projects
            WHERE id = ?
        """, (project_id,)).fetchone()

        if not project:

            return jsonify({
                "success": False,
                "message": "المشروع غير موجود"
            }), 404

        if project["status"] != "open":

            return jsonify({
                "success": False,
                "message": "المشروع غير متاح للعروض"
            }), 400

        if project["owner_id"] == user["id"]:

            return jsonify({
                "success": False,
                "message": "لا يمكنك تقديم عرض على مشروعك"
            }), 400

        existing = conn.execute("""
            SELECT id
            FROM offers
            WHERE project_id = ?
            AND user_id = ?
        """, (
            project_id,
            user["id"]
        )).fetchone()

        if existing:

            return jsonify({
                "success": False,
                "message": "لقد قدمت عرضاً بالفعل"
            }), 409

        cursor = conn.execute("""
            INSERT INTO offers (
                project_id,
                user_id,
                price,
                duration,
                description,
                status
            )
            VALUES (?, ?, ?, ?, ?, ?)
        """, (
            project_id,
            user["id"],
            price,
            duration,
            description,
            "pending"
        ))

        conn.execute("""
            INSERT INTO notifications (
                user_id,
                message
            )
            VALUES (?, ?)
        """, (
            project["owner_id"],
            "تم تقديم عرض جديد على مشروعك"
        ))

        conn.commit()

        return jsonify({
            "success": True,
            "id": cursor.lastrowid
        })


# ==========================================
# Edit and Withdraw Offers
# ==========================================

@app.route(
    "/api/offers/<int:offer_id>",
    methods=["PUT", "DELETE"]
)
def advanced_manage_offer(offer_id):

    user = advanced_current_user()

    if not user:

        return jsonify({
            "success": False,
            "message": "سجل الدخول أولاً"
        }), 401

    with advanced_db() as conn:

        conn.execute("BEGIN IMMEDIATE")

        offer = conn.execute("""
            SELECT
                o.*,
                p.status AS project_status
            FROM offers o
            JOIN projects p ON p.id = o.project_id
            WHERE o.id = ?
        """, (offer_id,)).fetchone()

        if not offer:

            return jsonify({
                "success": False,
                "message": "العرض غير موجود"
            }), 404

        if (
            offer["user_id"] != user["id"]
            and not advanced_is_admin(user)
        ):

            return jsonify({
                "success": False,
                "message": "ليس لديك صلاحية"
            }), 403

        if (
            offer["status"] != "pending"
            or offer["project_status"] != "open"
        ):

            return jsonify({
                "success": False,
                "message": "لا يمكن تعديل هذا العرض حالياً"
            }), 400

        if request.method == "DELETE":


            conn.execute("""
                DELETE FROM offers
                WHERE id = ?
            """, (offer_id,))

            conn.commit()

            return jsonify({
                "success": True,
                "message": "تم سحب العرض"
            })

        data = request.get_json(silent=True) or {}

        try:

            price = float(
                data.get("price", offer["price"])
            )

            duration = int(
                data.get("duration", offer["duration"])
            )

        except (ValueError, TypeError, OverflowError):

            return jsonify({
                "success": False,
                "message": "بيانات غير صحيحة"
            }), 400

        description = str(
            data.get(
                "description",
                offer["description"]
            )
        ).strip()

        if not (
            0 < price <= 1000000
            and 0 < duration <= 3650
            and 1 <= len(description) <= 10000
        ):

            return jsonify({
                "success": False,
                "message": "بيانات العرض غير صحيحة"
            }), 400

        conn.execute("""
            UPDATE offers
            SET price = ?,
                duration = ?,
                description = ?
            WHERE id = ?
        """, (
            price,
            duration,
            description,
            offer_id
        ))

        conn.commit()

        return jsonify({
            "success": True,
            "message": "تم تعديل العرض"
        })



# ==========================================
# ABU KANAN - WALLET SYSTEM
# ==========================================

from decimal import Decimal, InvalidOperation


# ==========================================
# Financial Settings
# ==========================================

MIN_DEPOSIT = 5
MIN_WITHDRAW = 10
MAX_TRANSACTION = 10000
PLATFORM_COMMISSION = 5


# ==========================================
# Financial Database
# ==========================================

def init_finance():

    with connect_db() as conn:

        conn.executescript("""

            CREATE TABLE IF NOT EXISTS wallets (

                user_id INTEGER PRIMARY KEY,

                balance INTEGER NOT NULL DEFAULT 0
                    CHECK(balance >= 0),

                pending INTEGER NOT NULL DEFAULT 0
                    CHECK(pending >= 0),

                earnings INTEGER NOT NULL DEFAULT 0,

                created_at DATETIME
                    DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY(user_id)
                    REFERENCES users(id)

            );


            CREATE TABLE IF NOT EXISTS financial_requests (

                id INTEGER PRIMARY KEY AUTOINCREMENT,

                user_id INTEGER NOT NULL,

                type TEXT NOT NULL,

                amount INTEGER NOT NULL
                    CHECK(amount > 0),

                method TEXT NOT NULL,

                details TEXT,

                status TEXT DEFAULT 'pending',

                admin_note TEXT,

                created_at DATETIME
                    DEFAULT CURRENT_TIMESTAMP,

                processed_at DATETIME,

                FOREIGN KEY(user_id)
                    REFERENCES users(id)

            );


            CREATE TABLE IF NOT EXISTS wallet_transactions (

                id INTEGER PRIMARY KEY AUTOINCREMENT,

                user_id INTEGER NOT NULL,

                type TEXT NOT NULL,

                amount INTEGER NOT NULL,

                description TEXT,

                created_at DATETIME
                    DEFAULT CURRENT_TIMESTAMP,

                FOREIGN KEY(user_id)
                    REFERENCES users(id)

            );


            CREATE TABLE IF NOT EXISTS platform_earnings (

                id INTEGER PRIMARY KEY AUTOINCREMENT,

                project_id INTEGER UNIQUE,

                amount INTEGER NOT NULL,

                description TEXT,

                created_at DATETIME
                    DEFAULT CURRENT_TIMESTAMP

            );


            CREATE TABLE IF NOT EXISTS financial_settings (

                name TEXT PRIMARY KEY,

                value TEXT NOT NULL

            );

        """)

        conn.execute("""

            INSERT OR IGNORE INTO financial_settings
            (name, value)

            VALUES ('commission', '5')

        """)


# ==========================================
# Amount Validation
# Store money as integer cents
# ==========================================

def money_to_cents(value):

    try:

        amount = Decimal(str(value))

        if not amount.is_finite():

            raise ValueError()

        if amount <= 0 or amount > MAX_TRANSACTION:

            raise ValueError()

        if amount != amount.quantize(Decimal("0.01")):

            raise ValueError()

        return int(amount * 100)

    except (
        InvalidOperation,
        ValueError,
        TypeError,
        OverflowError
    ):

        raise ValueError("Invalid amount")


def money_to_dollars(value):

    return value / 100


# ==========================================
# Create User Wallet
# ==========================================

def ensure_wallet(conn, user_id):

    conn.execute("""

        INSERT OR IGNORE INTO wallets
        (user_id)

        VALUES (?)

    """, (user_id,))


# ==========================================
# Transaction History
# ==========================================

def record_transaction(
    conn,
    user_id,
    transaction_type,
    amount,
    description
):

    conn.execute("""

        INSERT INTO wallet_transactions (

            user_id,
            type,
            amount,
            description

        )

        VALUES (?, ?, ?, ?)

    """, (
        user_id,
        transaction_type,
        amount,
        description
    ))


def finance_row(row):

    item = dict(row)

    for field in (
        "amount",
        "balance",
        "pending",
        "earnings"
    ):

        if field in item:

            item[field] = money_to_dollars(
                item[field]
            )

    return item


# ==========================================
# User Wallet API
# ==========================================

@app.route("/api/wallet", methods=["GET"])
def user_wallet():

    init_finance()

    with connect_db() as conn:

        user = current_user(conn)

        if not user:

            return error("سجل الدخول أولاً", 401)

        uid = user["id"]

        ensure_wallet(conn, uid)

        wallet = conn.execute("""

            SELECT * FROM wallets

            WHERE user_id = ?

        """, (uid,)).fetchone()

        transactions = conn.execute("""

            SELECT * FROM wallet_transactions

            WHERE user_id = ?

            ORDER BY id DESC

            LIMIT 100

        """, (uid,)).fetchall()

        requests_list = conn.execute("""

            SELECT * FROM financial_requests

            WHERE user_id = ?

            ORDER BY id DESC

            LIMIT 100

        """, (uid,)).fetchall()

        return jsonify(

            success=True,

            demo=True,

            currency="USD",

            balance=money_to_dollars(
                wallet["balance"]
            ),

            pending=money_to_dollars(
                wallet["pending"]
            ),

            earnings=money_to_dollars(
                wallet["earnings"]
            ),

            transactions=[
                finance_row(row)
                for row in transactions
            ],

            requests=[
                finance_row(row)
                for row in requests_list
            ]

        )


# ==========================================
# Deposit Request
# ==========================================

@app.route("/api/wallet/deposit", methods=["POST"])
def wallet_deposit():

    init_finance()

    with connect_db() as conn:

        user = current_user(conn)

        if not user:

            return error("سجل الدخول أولاً", 401)

        data = json_data()

        try:

            amount = money_to_cents(
                data.get("amount")
            )

        except ValueError:

            return error("المبلغ غير صحيح")

        if amount < MIN_DEPOSIT * 100:

            return error(
                "الحد الأدنى للإيداع 5 دولارات"
            )

        method = str(
            data.get("method", "demo")
        ).strip()

        if method != "demo":

            return error(
                "الإيداع الحقيقي غير متاح حالياً"
            )

        details = str(
            data.get("details", "")
        ).strip()[:500]

        ensure_wallet(conn, user["id"])

        cursor = conn.execute("""

            INSERT INTO financial_requests (

                user_id,
                type,
                amount,
                method,
                details

            )

            VALUES (?, 'deposit', ?, ?, ?)

        """, (
            user["id"],
            amount,
            method,
            details
        ))

        return jsonify(

            success=True,

            demo=True,

            id=cursor.lastrowid,

            message="تم إرسال طلب الإيداع التجريبي"

        )


# ==========================================
# Withdrawal Request
# ==========================================

@app.route("/api/wallet/withdraw", methods=["POST"])
def wallet_withdraw():

    init_finance()

    with connect_db() as conn:

        user = current_user(conn)

        if not user:

            return error("سجل الدخول أولاً", 401)

        data = json_data()

        try:

            amount = money_to_cents(
                data.get("amount")
            )

        except ValueError:

            return error("المبلغ غير صحيح")

        if amount < MIN_WITHDRAW * 100:

            return error(
                "الحد الأدنى للسحب 10 دولارات"
            )

        method = str(
            data.get("method", "demo")
        ).strip()

        if method != "demo":

            return error(
                "السحب الحقيقي غير متاح حالياً"
            )

        details = str(
            data.get("details", "")
        ).strip()[:500]

        uid = user["id"]

        conn.execute("BEGIN IMMEDIATE")

        ensure_wallet(conn, uid)

        wallet = conn.execute("""

            SELECT * FROM wallets

            WHERE user_id = ?

        """, (uid,)).fetchone()

        if wallet["balance"] < amount:

            return error("الرصيد غير كافٍ")

        # Reserve withdrawal amount

        conn.execute("""

            UPDATE wallets

            SET balance = balance - ?,

                pending = pending + ?

            WHERE user_id = ?

        """, (
            amount,
            amount,
            uid
        ))

        cursor = conn.execute("""

            INSERT INTO financial_requests (

                user_id,
                type,
                amount,
                method,
                details

            )

            VALUES (?, 'withdraw', ?, ?, ?)

        """, (
            uid,
            amount,
            method,
            details
        ))

        record_transaction(

            conn,
            uid,
            "withdraw_pending",
            amount,
            "حجز مبلغ طلب السحب التجريبي"

        )

        return jsonify(

            success=True,

            demo=True,

            id=cursor.lastrowid,

            message="تم إرسال طلب السحب"

        )


# ==========================================
# Admin Financial Dashboard
# ==========================================

@app.route("/api/admin/finance", methods=["GET"])
def admin_finance():

    init_finance()

    with connect_db() as conn:

        admin_user = current_user(conn)

        if not is_admin(admin_user):

            return error("ليس لديك صلاحية", 403)

        stats = {}

        stats["total_balance"] = conn.execute("""

            SELECT COALESCE(SUM(balance), 0)

            FROM wallets

        """).fetchone()[0] / 100

        stats["total_pending"] = conn.execute("""

            SELECT COALESCE(SUM(pending), 0)

            FROM wallets

        """).fetchone()[0] / 100

        stats["platform_earnings"] = conn.execute("""

            SELECT COALESCE(SUM(amount), 0)

            FROM platform_earnings

        """).fetchone()[0] / 100

        stats["total_deposits"] = conn.execute("""

            SELECT COALESCE(SUM(amount), 0)

            FROM financial_requests

            WHERE type = 'deposit'

            AND status = 'approved'

        """).fetchone()[0] / 100

        stats["total_withdrawals"] = conn.execute("""

            SELECT COALESCE(SUM(amount), 0)

            FROM financial_requests

            WHERE type = 'withdraw'

            AND status = 'approved'

        """).fetchone()[0] / 100

        stats["pending_requests"] = conn.execute("""

            SELECT COUNT(*)

            FROM financial_requests

            WHERE status = 'pending'

        """).fetchone()[0]

        commission = conn.execute("""

            SELECT value

            FROM financial_settings

            WHERE name = 'commission'

        """).fetchone()[0]

        requests_list = conn.execute("""

            SELECT

                f.*,

                u.name,

                u.username,

                u.email

            FROM financial_requests f

            JOIN users u ON u.id = f.user_id

            ORDER BY f.id DESC

        """).fetchall()

        wallets = conn.execute("""

            SELECT

                u.id,

                u.name,

                u.username,

                u.email,

                COALESCE(w.balance, 0) AS balance,

                COALESCE(w.pending, 0) AS pending,

                COALESCE(w.earnings, 0) AS earnings

            FROM users u

            LEFT JOIN wallets w

            ON w.user_id = u.id

            ORDER BY u.id DESC

        """).fetchall()

        transactions = conn.execute("""

            SELECT t.*, u.name, u.username

            FROM wallet_transactions t

            JOIN users u ON u.id = t.user_id

            ORDER BY t.id DESC

            LIMIT 200

        """).fetchall()

        return jsonify(

            success=True,

            demo=True,

            stats=stats,

            commission=float(commission),

            requests=[
                finance_row(row)
                for row in requests_list
            ],

            wallets=[
                finance_row(row)
                for row in wallets
            ],

            transactions=[
                finance_row(row)
                for row in transactions
            ]

        )


# ==========================================
# Admin Approve or Reject Requests
# ==========================================

@app.route(
    "/api/admin/finance/<int:request_id>",
    methods=["PATCH"]
)
def admin_financial_request(request_id):

    init_finance()

    with connect_db() as conn:

        admin_user = current_user(conn)

        if not is_admin(admin_user):

            return error("ليس لديك صلاحية", 403)

        data = json_data()

        action = data.get("action")

        note = str(
            data.get("note", "")
        ).strip()[:500]

        if action not in ("approve", "reject"):

            return error("العملية غير صحيحة")

        conn.execute("BEGIN IMMEDIATE")

        financial = conn.execute("""

            SELECT *

            FROM financial_requests

            WHERE id = ?

        """, (request_id,)).fetchone()

        if not financial:

            return error("الطلب غير موجود", 404)

        if financial["status"] != "pending":

            return error(
                "تمت معالجة هذا الطلب مسبقاً",
                409
            )

        uid = financial["user_id"]

        amount = financial["amount"]

        transaction_type = financial["type"]

        ensure_wallet(conn, uid)

        if transaction_type == "deposit":

            if action == "approve":

                conn.execute("""

                    UPDATE wallets

                    SET balance = balance + ?

                    WHERE user_id = ?

                """, (amount, uid))

                record_transaction(

                    conn,
                    uid,
                    "deposit",
                    amount,
                    "إيداع تجريبي معتمد"

                )

        elif transaction_type == "withdraw":

            wallet = conn.execute("""

                SELECT pending

                FROM wallets

                WHERE user_id = ?

            """, (uid,)).fetchone()

            if wallet["pending"] < amount:

                return error("خطأ في الرصيد المحجوز", 409)

            if action == "approve":

                conn.execute("""

                    UPDATE wallets

                    SET pending = pending - ?

                    WHERE user_id = ?

                """, (amount, uid))

                record_transaction(

                    conn,
                    uid,
                    "withdraw",
                    amount,
                    "سحب تجريبي معتمد"

                )

            else:

                conn.execute("""

                    UPDATE wallets

                    SET pending = pending - ?,

                        balance = balance + ?

                    WHERE user_id = ?

                """, (
                    amount,
                    amount,
                    uid
                ))

                record_transaction(

                    conn,
                    uid,
                    "refund",
                    amount,
                    "إعادة مبلغ السحب المرفوض"

                )

        else:

            return error("نوع الطلب غير صالح")

        status = (
            "approved"
            if action == "approve"
            else "rejected"
        )

        conn.execute("""

            UPDATE financial_requests

            SET status = ?,

                admin_note = ?,

                processed_at = CURRENT_TIMESTAMP

            WHERE id = ?

        """, (
            status,
            note,
            request_id
        ))

        notify(

            conn,
            uid,

            "تم قبول طلبك المالي التجريبي"
            if action == "approve"
            else "تم رفض طلبك المالي"

        )

        return jsonify(

            success=True,

            status=status,

            demo=True

        )


# ==========================================
# Change Platform Commission
# ==========================================

@app.route(
    "/api/admin/commission",
    methods=["PATCH"]
)
def change_platform_commission():

    init_finance()

    with connect_db() as conn:

        user = current_user(conn)

        if not is_admin(user):

            return error("ليس لديك صلاحية", 403)

        try:

            commission = float(
                json_data().get("commission")
            )

            if not math.isfinite(commission):

                raise ValueError()

            if not 0 <= commission <= 100:

                raise ValueError()

        except (ValueError, TypeError, OverflowError):

            return error("نسبة العمولة غير صحيحة")

        conn.execute("""

            UPDATE financial_settings

            SET value = ?

            WHERE name = 'commission'

        """, (str(commission),))

        return jsonify(

            success=True,

            commission=commission

        )


# ==========================================
# Available Languages
# ==========================================

@app.route("/api/languages")
def available_languages():

    return jsonify(

        success=True,

        languages=[

            {
                "code": "ar",
                "name": "العربية",
                "direction": "rtl"
            },

            {
                "code": "en",
                "name": "English",
                "direction": "ltr"
            },

            {
                "code": "fr",
                "name": "Français",
                "direction": "ltr"
            },

            {
                "code": "tr",
                "name": "Türkçe",
                "direction": "ltr"
            },

            {
                "code": "es",
                "name": "Español",
                "direction": "ltr"
            }

        ]

    )







# ==========================================
# ABU KANAN - OFFICIAL ADMIN PERMISSIONS
# ==========================================

@app.before_request
def protect_account_permissions():

    if not request.path.startswith("/api/"):
        return

    if request.method not in ("POST", "PUT", "PATCH", "DELETE"):
        return

    with connect_db() as conn:

        user = current_user(conn)

        if not user:
            return

        if user["role"] not in ("admin", "super_admin"):
            return

        restricted_actions = {
            "projects",
            "project_offers",
            "advanced_admin_offer",
            "services",
            "follow_user",
            "review_project",
            "add_portfolio",
            "accept_offer",
            "project_status"
        }

        if (
            request.method == "POST"
            and request.endpoint in restricted_actions
        ):
            return error(
                "حساب الإدارة الرسمي غير مخصص لهذه العملية",
                403
            )


# ==========================================
# FOLLOWERS AND FOLLOWING
# ==========================================

@app.route("/api/users/<int:uid>/followers")
def get_user_followers(uid):

    with connect_db() as conn:

        target = conn.execute("""
            SELECT id FROM users
            WHERE id = ? AND active = 1
        """, (uid,)).fetchone()

        if not target:
            return error("المستخدم غير موجود", 404)

        rows = conn.execute("""
            SELECT
                u.id,
                u.name,
                u.username,
                u.avatar,
                u.role,
                u.account_type
            FROM followers f
            JOIN users u ON u.id = f.follower_id
            WHERE f.user_id = ?
            AND u.active = 1
            ORDER BY u.id DESC
        """, (uid,)).fetchall()

        return jsonify(
            success=True,
            count=len(rows),
            followers=[
                {
                    **dict(row),
                    "verified": row["role"] == "super_admin"
                }
                for row in rows
            ]
        )


@app.route("/api/users/<int:uid>/following")
def get_user_following(uid):

    with connect_db() as conn:

        rows = conn.execute("""
            SELECT
                u.id,
                u.name,
                u.username,
                u.avatar,
                u.role,
                u.account_type
            FROM followers f
            JOIN users u ON u.id = f.user_id
            WHERE f.follower_id = ?
            AND u.active = 1
            ORDER BY u.id DESC
        """, (uid,)).fetchall()

        return jsonify(
            success=True,
            count=len(rows),
            following=[
                {
                    **dict(row),
                    "verified": row["role"] == "super_admin"
                }
                for row in rows
            ]
        )


# ==========================================
# OFFICIAL PLATFORM PROFILE
# ==========================================

@app.route("/api/official-profile")
def official_profile():

    with connect_db() as conn:

        manager = conn.execute("""
            SELECT * FROM users
            WHERE username = ?
            AND role = 'super_admin'
            AND active = 1
        """, ("0101",)).fetchone()

        if not manager:
            return error("حساب الإدارة غير موجود", 404)

        followers = conn.execute("""
            SELECT COUNT(*)
            FROM followers f
            JOIN users u ON u.id = f.follower_id
            WHERE f.user_id = ?
            AND u.active = 1
        """, (manager["id"],)).fetchone()[0]

        viewer = current_user(conn)

        following = False

        if viewer:

            following = bool(conn.execute("""
                SELECT 1 FROM followers
                WHERE follower_id = ?
                AND user_id = ?
            """, (
                viewer["id"],
                manager["id"]
            )).fetchone())

        return jsonify(
            success=True,
            profile={
                "id": manager["id"],
                "name": "Abu Kanan",
                "username": manager["username"],
                "official": True,
                "verified": True,
                "avatar": manager["avatar"],
                "cover": manager["cover"],
                "bio": "الحساب الرسمي لإدارة منصة Abu Kanan",
                "followers": followers,
                "following": following,
                "can_follow": bool(
                    viewer
                    and viewer["role"] not in (
                        "admin", "super_admin"
                    )
                )
            }
        )
# ==========================================
# ABU KANAN - MARKETPLACE V2
# ==========================================

def init_marketplace_v2():

    with connect_db() as conn:

        conn.executescript("""
            CREATE TABLE IF NOT EXISTS favorite_projects (
                user_id INTEGER NOT NULL,
                project_id INTEGER NOT NULL,
                PRIMARY KEY(user_id, project_id),
                FOREIGN KEY(user_id)
                    REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY(project_id)
                    REFERENCES projects(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS favorite_services (
                user_id INTEGER NOT NULL,
                service_id INTEGER NOT NULL,
                PRIMARY KEY(user_id, service_id),
                FOREIGN KEY(user_id)
                    REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY(service_id)
                    REFERENCES services(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS verification_requests (
                user_id INTEGER PRIMARY KEY,
                reason TEXT NOT NULL,
                status TEXT DEFAULT 'pending',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id)
                    REFERENCES users(id) ON DELETE CASCADE
            );
        """)

        columns = {
            row["name"] for row in
            conn.execute("PRAGMA table_info(users)")
        }

        if "verified" not in columns:
            conn.execute("""
                ALTER TABLE users
                ADD COLUMN verified INTEGER DEFAULT 0
            """)


# ==========================================
# ADVANCED SEARCH
# ==========================================

@app.route("/api/search/advanced")
def marketplace_advanced_search():

    q = request.args.get("q", "").strip()
    category = request.args.get("category", "").strip()
    skills = request.args.get("skills", "").strip()

    try:
        minimum = float(request.args.get("min", 0))
        maximum = float(request.args.get("max", 1000000000))
        duration = int(request.args.get("duration", 36500))

        if (
            not math.isfinite(minimum)
            or not math.isfinite(maximum)
            or minimum < 0
            or maximum < minimum
            or duration <= 0
        ):
            raise ValueError()

    except (ValueError, TypeError, OverflowError):
        return error("خيارات البحث غير صحيحة")

    with connect_db() as conn:

        rows = conn.execute("""
            SELECT p.*,
                   u.name AS owner_name,
                   u.username AS owner_username,
                   u.avatar AS owner_avatar,

                   (SELECT COUNT(*) FROM offers
                    WHERE project_id = p.id)
                    AS offers_count

            FROM projects p
            JOIN users u ON u.id = p.owner_id

            WHERE u.active = 1
            AND p.status = 'open'

            AND (
                p.title LIKE ?
                OR p.description LIKE ?
                OR p.skills LIKE ?
            )

            AND COALESCE(p.category, '') LIKE ?
            AND COALESCE(p.skills, '') LIKE ?
            AND p.budget_max >= ?
            AND p.budget_min <= ?
            AND p.duration <= ?

            ORDER BY p.id DESC
            LIMIT 100

        """, (
            f"%{q}%",
            f"%{q}%",
            f"%{q}%",
            f"%{category}%",
            f"%{skills}%",
            minimum,
            maximum,
            duration
        )).fetchall()

        user = current_user(conn)
        result = []

        for row in rows:

            item = dict(row)

            item["can_edit"] = bool(
                user and (
                    user["id"] == row["owner_id"]
                    or is_admin(user)
                )
            )

            result.append(item)

        return jsonify(
            success=True,
            projects=result,
            total=len(result)
        )


# ==========================================
# FAVORITES
# ==========================================

@app.route("/api/favorites/<kind>/<int:item_id>",
           methods=["POST", "DELETE"])
def marketplace_favorite(kind, item_id):

    types = {
        "project": (
            "projects",
            "favorite_projects",
            "project_id"
        ),
        "service": (
            "services",
            "favorite_services",
            "service_id"
        )
    }

    if kind not in types:
        return error("نوع العنصر غير صحيح")

    source, table, column = types[kind]

    with connect_db() as conn:

        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        uid = user["id"]

        if request.method == "DELETE":

            conn.execute(f"""
                DELETE FROM {table}
                WHERE user_id = ?
                AND {column} = ?
            """, (uid, item_id))

            return jsonify(
                success=True,
                favorite=False
            )

        exists = conn.execute(f"""
            SELECT x.id
            FROM {source} x
            JOIN users u ON u.id = x.owner_id
            WHERE x.id = ?
            AND u.active = 1
        """, (item_id,)).fetchone()

        if not exists:
            return error("العنصر غير موجود", 404)

        conn.execute(f"""
            INSERT OR IGNORE INTO {table}
            (user_id, {column})
            VALUES (?, ?)
        """, (uid, item_id))

        return jsonify(
            success=True,
            favorite=True
        )


@app.route("/api/favorites")
def marketplace_favorites():

    with connect_db() as conn:

        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        projects = conn.execute("""
            SELECT p.*,
                   u.name AS owner_name,
                   u.username AS owner_username,
                   u.avatar AS owner_avatar,
                   (SELECT COUNT(*) FROM offers
                    WHERE project_id = p.id)
                    AS offers_count

            FROM favorite_projects f
            JOIN projects p ON p.id = f.project_id
            JOIN users u ON u.id = p.owner_id
            WHERE f.user_id = ?
            AND u.active = 1
            ORDER BY p.id DESC
        """, (user["id"],)).fetchall()

        services = conn.execute("""
            SELECT s.*,
                   u.name AS owner_name,
                   u.username AS owner_username,
                   u.avatar AS owner_avatar

            FROM favorite_services f
            JOIN services s ON s.id = f.service_id
            JOIN users u ON u.id = s.owner_id
            WHERE f.user_id = ?
            AND u.active = 1
            ORDER BY s.id DESC
        """, (user["id"],)).fetchall()

        return jsonify(
            success=True,
            projects=[dict(p) for p in projects],
            services=[dict(s) for s in services]
        )


# ==========================================
# ==========================================
# ACCOUNT VERIFICATION
# ==========================================

@app.route("/api/verification", methods=["GET"])
def marketplace_verification():

    with connect_db() as conn:

        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        row = conn.execute("""
            SELECT * FROM verification_requests
            WHERE user_id = ?
        """, (user["id"],)).fetchone()

        return jsonify(
            success=True,
            verified=bool(
                user["verified"] or is_admin(user)
            ),
            request=dict(row) if row else None
        )


# ==========================================
# ADMIN VERIFICATION
# ==========================================

@app.route("/api/admin/verification")
def marketplace_admin_verification():

    with connect_db() as conn:

        manager = current_user(conn)

        if not is_admin(manager):
            return error("غير مصرح لك", 403)

        rows = conn.execute("""
            SELECT v.*, u.name,
                   u.username, u.avatar,
                   d.full_name AS encrypted_name,
                   d.document_type,
                   CASE WHEN d.user_id IS NULL
                       THEN 0 ELSE 1
                   END AS has_documents

            FROM verification_requests v

            JOIN users u ON u.id = v.user_id

            LEFT JOIN identity_documents d
                ON d.user_id = v.user_id

            ORDER BY v.created_at DESC
        """).fetchall()

        result = []

        for row in rows:

            item = dict(row)

            encrypted = item.pop(
                "encrypted_name", None
            )

            item["full_name"] = ""

            if encrypted:

                try:

                    item["full_name"] = (
                        kw_identity_cipher()
                        .decrypt(encrypted)
                        .decode("utf-8")
                    )

                except Exception:

                    item["full_name"] = (
                        "تعذر فتح البيانات"
                    )

            result.append(item)

        response = jsonify(
            success=True,
            requests=result
        )

        response.headers["Cache-Control"] = (
            "no-store, private"
        )

        return response


# ==========================================
# VERIFICATION DECISION
# ==========================================

@app.route("/api/admin/verification/<int:uid>",
           methods=["PATCH"])
def marketplace_verification_decision(uid):

    with connect_db() as conn:

        manager = current_user(conn)

        if not is_admin(manager):
            return error("غير مصرح لك", 403)

        data = json_data()

        decision = data.get("decision")

        reason = str(
            data.get("reason", "")
        ).strip()

        if decision not in (
            "approved",
            "rejected",
            "revoked"
        ):
            return error("القرار غير صحيح")

        if len(reason) > 1000:
            return error("السبب طويل جداً")

        if decision != "approved" and not reason:
            return error("يرجى كتابة السبب")

        conn.execute("BEGIN IMMEDIATE")

        target = conn.execute("""
            SELECT * FROM users WHERE id = ?
        """, (uid,)).fetchone()

        if not target or is_admin(target):
            return error("الحساب غير صالح", 403)

        row = conn.execute("""
            SELECT * FROM verification_requests
            WHERE user_id = ?
        """, (uid,)).fetchone()

        if decision == "revoked":

            if not target["verified"]:
                return error("الحساب غير موثق")

        elif not row or row["status"] != "pending":

            return error("لا يوجد طلب قيد المراجعة", 409)

        if decision == "approved":

            document = conn.execute("""
                SELECT * FROM identity_documents
                WHERE user_id = ?
            """, (uid,)).fetchone()

            if not document:
                return error("لم يتم رفع وثائق الهوية")

            required = [
                "full_name",
                "selfie",
                "front_image"
            ]

            if document["document_type"] == "id":
                required.append("back_image")

            try:

                cipher = kw_identity_cipher()

                for field in required:

                    if not document[field]:
                        raise ValueError()

                    cipher.decrypt(document[field])

            except Exception:

                return error("الوثائق ناقصة أو غير قابلة للفتح")

        messages = {
            "approved": "تم توثيق حسابك بنجاح",
            "rejected": "تم رفض طلب التوثيق: " + reason,
            "revoked": "تم إلغاء توثيق حسابك: " + reason
        }

        conn.execute("""
            UPDATE users
            SET verified = ?
            WHERE id = ?
        """, (
            1 if decision == "approved" else 0,
            uid
        ))

        conn.execute("""
            INSERT INTO verification_requests (
                user_id, reason, status
            )
            VALUES (?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                reason = excluded.reason,
                status = excluded.status
        """, (
            uid,
            reason,
            decision
        ))

        conn.execute("""
            INSERT INTO identity_access_log (
                admin_id, user_id, action
            )
            VALUES (?, ?, ?)
        """, (
            manager["id"],
            uid,
            decision
        ))

        conn.execute("""
            DELETE FROM identity_documents
            WHERE user_id = ?
        """, (uid,))

        notify(conn, uid, messages[decision])

        return jsonify(
            success=True,
            message=messages[decision]
        )

# ==========================================
# PUBLIC VERIFIED BADGE
# ==========================================

marketplace_original_public_user = public_user


def public_user(user):

    result = marketplace_original_public_user(user)

    if "verified" in user.keys():

        result["verified"] = bool(
            user["verified"] or result["official"]
        )

    return result





# ==========================================
# KANANWORK - SECURITY VERIFICATION
# ==========================================

import time


@app.route("/api/captcha", methods=["GET"])
def kw_captcha():

    purpose = request.args.get("purpose", "login")

    if purpose not in ("login", "register"):
        return error("طلب غير صالح")

    a = secrets.randbelow(5) + 1
    b = secrets.randbelow(5) + 1

    if secrets.randbelow(2) == 0:
        question = f"{a} + {b}"
        answer = a + b
    else:
        a, b = max(a, b), min(a, b)
        question = f"{a} - {b}"
        answer = a - b

    token = secrets.token_urlsafe(24)

    with connect_db() as conn:

        conn.execute("""
            CREATE TABLE IF NOT EXISTS kw_captcha (
                token TEXT PRIMARY KEY,
                answer INTEGER NOT NULL,
                purpose TEXT NOT NULL,
                expires INTEGER NOT NULL
            )
        """)

        conn.execute(
            "DELETE FROM kw_captcha WHERE expires <= ?",
            (int(time.time()),)
        )

        conn.execute("""
            INSERT INTO kw_captcha
            (token, answer, purpose, expires)
            VALUES (?, ?, ?, ?)
        """, (
            token,
            answer,
            purpose,
            int(time.time()) + 300
        ))

    session["kw_captcha_" + purpose] = token

    response = jsonify(
        success=True,
        question=question,
        token=token
    )

    response.headers["Cache-Control"] = "no-store"

    return response


def kw_check_captcha(data, purpose):

    token = session.pop(
        "kw_captcha_" + purpose, None
    )

    if not token:
        return False

    with connect_db() as conn:

        conn.execute("BEGIN IMMEDIATE")

        row = conn.execute("""
            SELECT answer, expires, purpose
            FROM kw_captcha
            WHERE token = ?
        """, (token,)).fetchone()

        conn.execute("""
            DELETE FROM kw_captcha
            WHERE token = ?
        """, (token,))

        if not row:
            return False

        if data.get("captcha_token") != token:
            return False

        if row["expires"] <= int(time.time()):
            return False

        if row["purpose"] != purpose:
            return False

        answer = str(
            data.get("captcha_answer", "")
        ).strip()

        return answer == str(row["answer"])



# ==========================================
# KANANWORK - ACCOUNT SECURITY
# ==========================================

app.config["KW_AUTH_READY"] = True

KW_TERMS_VERSION = "1.0"


def init_kw_security():

    with connect_db() as conn:

        columns = {
            row["name"]
            for row in conn.execute(
                "PRAGMA table_info(users)"
            )
        }

        fields = {
            "terms_version": "TEXT",
            "terms_accepted_at": "TEXT",
            "privacy_version": "TEXT"
        }

        for name, definition in fields.items():

            if name not in columns:

                conn.execute(
                    f"ALTER TABLE users ADD COLUMN "
                    f"{name} {definition}"
                )

        conn.execute("""
            CREATE TABLE IF NOT EXISTS kw_auth_attempts (
                address TEXT NOT NULL,
                purpose TEXT NOT NULL,
                created_at INTEGER NOT NULL
            )
        """)

        conn.execute("""
            CREATE INDEX IF NOT EXISTS
            kw_auth_attempts_index
            ON kw_auth_attempts
            (address, purpose, created_at)
        """)


@app.before_request
def kw_protect_auth():

    if request.method != "POST":
        return

    if request.endpoint not in ("login", "register"):
        return

    purpose = request.endpoint
    address = request.remote_addr or "unknown"
    now = int(time.time())

    with connect_db() as conn:

        conn.execute("BEGIN IMMEDIATE")

        conn.execute("""
            DELETE FROM kw_auth_attempts
            WHERE created_at < ?
        """, (now - 600,))

        attempts = conn.execute("""
            SELECT COUNT(*)
            FROM kw_auth_attempts
            WHERE address = ?
            AND purpose = ?
        """, (address, purpose)).fetchone()[0]

        if attempts >= 15:
            return error(
                "محاولات كثيرة، حاول بعد 10 دقائق",
                429
            )

        conn.execute("""
            INSERT INTO kw_auth_attempts
            (address, purpose, created_at)
            VALUES (?, ?, ?)
        """, (address, purpose, now))

    if not app.config["KW_AUTH_READY"]:
        return

    data = json_data()

    if purpose == "register":

        if data.get("accept_terms") is not True:
            return error(
                "يجب الموافقة على الشروط والخصوصية"
            )

        if data.get("password") != data.get(
            "confirm_password"
        ):
            return error("كلمتا المرور غير متطابقتين")

    if not kw_check_captcha(data, purpose):

        return jsonify(
            success=False,
            code="CAPTCHA_INVALID",
            message="الإجابة غير صحيحة أو انتهت صلاحية السؤال"
        ), 400


@app.route("/api/legal/version")
def kw_legal_version():

    return jsonify(
        success=True,
        terms_version=KW_TERMS_VERSION,
        privacy_version=KW_TERMS_VERSION
    )



# ==========================================
# KANANWORK - SERVICE ORDERS
# ==========================================

def init_service_orders():

    with connect_db() as conn:

        conn.executescript("""

            CREATE TABLE IF NOT EXISTS service_orders (

                id INTEGER PRIMARY KEY AUTOINCREMENT,

                service_id INTEGER NOT NULL,

                buyer_id INTEGER NOT NULL,

                seller_id INTEGER NOT NULL,

                title TEXT NOT NULL,

                amount INTEGER NOT NULL CHECK(amount > 0),

                commission INTEGER NOT NULL,

                seller_amount INTEGER NOT NULL,

                status TEXT NOT NULL DEFAULT 'in_progress',

                request_key TEXT NOT NULL,

                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

                completed_at DATETIME,

                UNIQUE(buyer_id, request_key),

                FOREIGN KEY(buyer_id) REFERENCES users(id),

                FOREIGN KEY(seller_id) REFERENCES users(id)

            );

            CREATE INDEX IF NOT EXISTS service_orders_buyer
            ON service_orders(buyer_id);

            CREATE INDEX IF NOT EXISTS service_orders_seller
            ON service_orders(seller_id);

        """)


@app.route("/api/services/<int:sid>/purchase", methods=["POST"])
def purchase_service(sid):

    data = json_data()

    key = str(data.get("request_key", "")).strip()

    if not key or len(key) > 100:
        return error("رقم الطلب غير صالح")

    with connect_db() as conn:

        conn.execute("BEGIN IMMEDIATE")

        buyer = current_user(conn)

        if not buyer:
            return error("سجل الدخول أولاً", 401)

        if is_admin(buyer) or buyer["is_demo"]:
            return error("هذا الحساب لا يستطيع الشراء", 403)

        if buyer["account_type"] not in ("client", "both"):
            return error("نوع الحساب لا يسمح بالشراء", 403)

        existing = conn.execute("""
            SELECT id, service_id
            FROM service_orders
            WHERE buyer_id = ? AND request_key = ?
        """, (buyer["id"], key)).fetchone()

        if existing:

            if existing["service_id"] != sid:
                return error("رقم الطلب مستخدم", 409)

            return jsonify(
                success=True,
                order_id=existing["id"]
            )

        service = conn.execute("""
            SELECT s.*, u.active, u.is_demo, u.role
            FROM services s
            JOIN users u ON u.id = s.owner_id
            WHERE s.id = ?
        """, (sid,)).fetchone()

        if not service or not service["active"]:
            return error("الخدمة غير موجودة", 404)

        if service["is_demo"] or service["role"] == "super_admin":
            return error("الخدمة غير متاحة للشراء", 403)

        if service["owner_id"] == buyer["id"]:
            return error("لا يمكنك شراء خدمتك")

        try:
            amount = money_to_cents(service["price"])
        except ValueError:
            return error("سعر الخدمة غير صالح")

        commission = (amount * 5 + 50) // 100

        seller_amount = amount - commission

        ensure_wallet(conn, buyer["id"])

        updated = conn.execute("""
            UPDATE wallets
            SET balance = balance - ?
            WHERE user_id = ?
            AND balance >= ?
        """, (
            amount,
            buyer["id"],
            amount
        ))

        if updated.rowcount != 1:
            return error("رصيد المحفظة غير كافٍ")

        cursor = conn.execute("""
            INSERT INTO service_orders (
                service_id,
                buyer_id,
                seller_id,
                title,
                amount,
                commission,
                seller_amount,
                request_key
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            sid,
            buyer["id"],
            service["owner_id"],
            service["title"],
            amount,
            commission,
            seller_amount,
            key
        ))

        order_id = cursor.lastrowid

        record_transaction(
            conn,
            buyer["id"],
            "service_purchase",
            -amount,
            f"شراء خدمة - طلب #{order_id}"
        )

        notify(
            conn,
            service["owner_id"],
            "لديك طلب شراء خدمة جديد"
        )

        return jsonify(
            success=True,
            order_id=order_id
        ), 201


@app.route("/api/service-orders")
def get_service_orders():

    with connect_db() as conn:

        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        sql = """
            SELECT o.*,
                   b.name AS buyer_name,
                   s.name AS seller_name
            FROM service_orders o
            JOIN users b ON b.id = o.buyer_id
            JOIN users s ON s.id = o.seller_id
        """

        if is_admin(user):

            rows = conn.execute(
                sql + " ORDER BY o.id DESC"
            ).fetchall()

        else:

            rows = conn.execute(
                sql + """
                    WHERE o.buyer_id = ?
                    OR o.seller_id = ?
                    ORDER BY o.id DESC
                """,
                (user["id"], user["id"])
            ).fetchall()

        return jsonify(
            success=True,
            orders=[dict(row) for row in rows]
        )



# ==========================================
# KANANWORK - ORDER MANAGEMENT
# ==========================================

@app.route("/api/service-orders/<int:oid>/status", methods=["POST"])
def update_service_order(oid):

    action = json_data().get("action")

    with connect_db() as conn:

        conn.execute("BEGIN IMMEDIATE")

        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        order = conn.execute("""
            SELECT *
            FROM service_orders
            WHERE id = ?
        """, (oid,)).fetchone()

        if not order:
            return error("الطلب غير موجود", 404)

        uid = user["id"]

        buyer_id = order["buyer_id"]

        seller_id = order["seller_id"]

        status = order["status"]

        if user["is_demo"]:
            return error("العملية غير متاحة", 403)

        if status in ("completed", "cancelled"):
            return error("تم إغلاق هذا الطلب مسبقاً", 409)

        # Deliver service

        if action == "deliver":

            if uid != seller_id:
                return error("ليس لديك صلاحية التسليم", 403)

            if status != "in_progress":
                return error("حالة الطلب لا تسمح بالتسليم", 409)

            conn.execute("""
                UPDATE service_orders
                SET status = 'delivered'
                WHERE id = ?
            """, (oid,))

            notify(
                conn,
                buyer_id,
                "تم تسليم خدمتك، يرجى مراجعتها"
            )

            new_status = "delivered"

        # Complete order

        elif action == "complete":

            if uid != buyer_id:
                return error("ليس لديك صلاحية التأكيد", 403)

            if status != "delivered":
                return error("يجب تسليم الخدمة أولاً", 409)

            manager = conn.execute("""
                SELECT id FROM users
                WHERE username = '0101'
                AND role = 'super_admin'
            """).fetchone()

            if not manager:
                return error("تعذر تحديد حساب المنصة", 500)

            manager_id = manager["id"]

            ensure_wallet(conn, seller_id)

            ensure_wallet(conn, manager_id)

            seller_amount = order["seller_amount"]

            commission = order["commission"]

            conn.execute("""
                UPDATE wallets
                SET balance = balance + ?,
                    earnings = earnings + ?
                WHERE user_id = ?
            """, (
                seller_amount,
                seller_amount,
                seller_id
            ))

            conn.execute("""
                UPDATE wallets
                SET balance = balance + ?,
                    earnings = earnings + ?
                WHERE user_id = ?
            """, (
                commission,
                commission,
                manager_id
            ))

            record_transaction(
                conn,
                seller_id,
                "service_earning",
                seller_amount,
                f"أرباح الخدمة #{oid}"
            )

            record_transaction(
                conn,
                manager_id,
                "platform_commission",
                commission,
                f"عمولة الخدمة #{oid}"
            )

            conn.execute("""
                UPDATE service_orders
                SET status = 'completed',
                    completed_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """, (oid,))

            notify(
                conn,
                seller_id,
                "تم تأكيد استلام الخدمة وإضافة أرباحك"
            )

            new_status = "completed"

        # Cancel order and refund

        elif action == "cancel":

            if not is_admin(user):
                return error("الإلغاء يحتاج موافقة الإدارة", 403)

            ensure_wallet(conn, buyer_id)

            conn.execute("""
                UPDATE wallets
                SET balance = balance + ?
                WHERE user_id = ?
            """, (
                order["amount"],
                buyer_id
            ))

            record_transaction(
                conn,
                buyer_id,
                "service_refund",
                order["amount"],
                f"استرداد قيمة الطلب #{oid}"
            )

            conn.execute("""
                UPDATE service_orders
                SET status = 'cancelled'
                WHERE id = ?
            """, (oid,))

            notify(
                conn,
                buyer_id,
                "تم إلغاء الطلب وإعادة المبلغ إلى محفظتك"
            )

            notify(
                conn,
                seller_id,
                "تم إلغاء طلب الخدمة بواسطة الإدارة"
            )

            new_status = "cancelled"

        else:

            return error("العملية غير صحيحة")

        return jsonify(
            success=True,
            status=new_status,
            order_id=oid
        )

# ==========================================
# KANANWORK - PROJECT PAYMENTS
# ==========================================

def init_project_payments():

    with connect_db() as conn:

        conn.execute("""
            CREATE TABLE IF NOT EXISTS project_payments (
                project_id INTEGER PRIMARY KEY,
                offer_id INTEGER NOT NULL,
                buyer_id INTEGER NOT NULL,
                freelancer_id INTEGER NOT NULL,
                amount INTEGER NOT NULL CHECK(amount > 0),
                commission INTEGER NOT NULL,
                freelancer_amount INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'held',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                processed_at DATETIME,
                FOREIGN KEY(project_id) REFERENCES projects(id),
                FOREIGN KEY(buyer_id) REFERENCES users(id),
                FOREIGN KEY(freelancer_id) REFERENCES users(id)
            )
        """)


def kw_hold_project_payment(conn, offer):

    buyer_id = offer["owner_id"]
    freelancer_id = offer["user_id"]

    members = conn.execute("""
        SELECT id, is_demo, active, role
        FROM users
        WHERE id IN (?, ?)
    """, (buyer_id, freelancer_id)).fetchall()

    if len(members) != 2:
        return "بيانات الحسابات غير صحيحة"

    if any(
        member["is_demo"]
        or not member["active"]
        or member["role"] == "super_admin"
        for member in members
    ):
        return "العملية غير متاحة"

    if offer["status"] != "pending":
        return "العرض غير متاح"

    try:
        amount = money_to_cents(offer["price"])
    except ValueError:
        return "قيمة العرض غير صحيحة"

    commission = (amount * 5 + 50) // 100
    net = amount - commission

    ensure_wallet(conn, buyer_id)

    updated = conn.execute("""
        UPDATE wallets
        SET balance = balance - ?
        WHERE user_id = ?
        AND balance >= ?
    """, (amount, buyer_id, amount))

    if updated.rowcount != 1:
        return "رصيد المحفظة غير كافٍ"

    conn.execute("""
        INSERT INTO project_payments (
            project_id,
            offer_id,
            buyer_id,
            freelancer_id,
            amount,
            commission,
            freelancer_amount
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (
        offer["project_id"],
        offer["id"],
        buyer_id,
        freelancer_id,
        amount,
        commission,
        net
    ))

    record_transaction(
        conn,
        buyer_id,
        "project_payment",
        -amount,
        f"حجز قيمة المشروع #{offer['project_id']}"
    )

    return None


def kw_release_project_payment(conn, pid):

    payment = conn.execute("""
        SELECT * FROM project_payments
        WHERE project_id = ?
    """, (pid,)).fetchone()

    if not payment:
        return "لا يوجد مبلغ محجوز لهذا المشروع"

    if payment["status"] != "held":
        return "تمت معالجة المبلغ مسبقاً"

    manager = conn.execute("""
        SELECT id FROM users
        WHERE username = '0101'
        AND role = 'super_admin'
    """).fetchone()

    if not manager:
        return "حساب المنصة غير موجود"

    freelancer_id = payment["freelancer_id"]
    manager_id = manager["id"]

    net = payment["freelancer_amount"]
    commission = payment["commission"]

    ensure_wallet(conn, freelancer_id)
    ensure_wallet(conn, manager_id)

    for uid, value, kind in (
        (freelancer_id, net, "project_earning"),
        (manager_id, commission, "platform_commission")
    ):

        conn.execute("""
            UPDATE wallets
            SET balance = balance + ?,
                earnings = earnings + ?
            WHERE user_id = ?
        """, (value, value, uid))

        record_transaction(
            conn,
            uid,
            kind,
            value,
            f"تسوية المشروع #{pid}"
        )

    conn.execute("""
        INSERT INTO platform_earnings (
            project_id,
            amount,
            description
        )
        VALUES (?, ?, ?)
    """, (
        pid,
        commission,
        f"عمولة المشروع #{pid}"
    ))

    conn.execute("""
        UPDATE project_payments
        SET status = 'released',
            processed_at = CURRENT_TIMESTAMP
        WHERE project_id = ?
    """, (pid,))

    return None


@app.route(
    "/api/admin/projects/<int:pid>/refund",
    methods=["POST"]
)
def kw_refund_project(pid):

    with connect_db() as conn:

        conn.execute("BEGIN IMMEDIATE")

        user = current_user(conn)

        if not is_admin(user):
            return error("غير مصرح لك", 403)

        payment = conn.execute("""
            SELECT * FROM project_payments
            WHERE project_id = ?
        """, (pid,)).fetchone()

        if not payment:
            return error("لا يوجد مبلغ محجوز", 404)

        if payment["status"] != "held":
            return error("تمت معالجة المبلغ مسبقاً", 409)

        buyer_id = payment["buyer_id"]
        amount = payment["amount"]

        ensure_wallet(conn, buyer_id)

        conn.execute("""
            UPDATE wallets
            SET balance = balance + ?
            WHERE user_id = ?
        """, (amount, buyer_id))

        record_transaction(
            conn,
            buyer_id,
            "project_refund",
            amount,
            f"استرداد قيمة المشروع #{pid}"
        )

        conn.execute("""
            UPDATE project_payments
            SET status = 'refunded',
                processed_at = CURRENT_TIMESTAMP
            WHERE project_id = ?
        """, (pid,))

        conn.execute("""
            UPDATE projects
            SET status = 'cancelled'
            WHERE id = ?
        """, (pid,))

        notify(
            conn,
            buyer_id,
            "تم استرداد قيمة المشروع"
        )

        notify(
            conn,
            payment["freelancer_id"],
            "تم إلغاء المشروع بواسطة الإدارة"
        )

        return jsonify(success=True)

def init_performance_indexes():
    with connect_db() as conn:
        conn.executescript("""
            CREATE INDEX IF NOT EXISTS idx_messages_sender_receiver
            ON messages(sender_id, receiver_id, id);

            CREATE INDEX IF NOT EXISTS idx_messages_unread
            ON messages(receiver_id, is_read);

            CREATE INDEX IF NOT EXISTS idx_notifications_user
            ON notifications(user_id, is_read);

            CREATE INDEX IF NOT EXISTS idx_projects_owner
            ON projects(owner_id);

            CREATE INDEX IF NOT EXISTS idx_projects_status
            ON projects(status);

            CREATE INDEX IF NOT EXISTS idx_offers_project
            ON offers(project_id);

            CREATE INDEX IF NOT EXISTS idx_services_owner
            ON services(owner_id);

            CREATE INDEX IF NOT EXISTS idx_users_country
            ON users(country);

            CREATE INDEX IF NOT EXISTS idx_users_active
            ON users(active);

            CREATE INDEX IF NOT EXISTS idx_followers_user
            ON followers(user_id);
        """)

# ==========================================
# KANANWORK - VERIFIED ACCOUNT PERMISSIONS
# ==========================================

@app.before_request
def kw_require_verified_account():

    if request.method != "POST":
        return

    restricted_endpoints = {
        "projects",
        "project_offers",
        "services",
        "add_portfolio",
        "accept_offer",
        "purchase_service",
        "wallet_withdraw"
    }

    if request.endpoint not in restricted_endpoints:
        return

    with connect_db() as conn:

        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        if is_admin(user):
            return

        if not user["verified"]:

            return jsonify(
                success=False,
                code="VERIFICATION_REQUIRED",
                message="يجب توثيق هويتك أولاً"
            ), 403



            # ==========================================
# KANANWORK - IDENTITY DOCUMENTS
# ==========================================

from cryptography.fernet import Fernet
from PIL import Image, ImageOps
from io import BytesIO
from flask import Response


def kw_identity_cipher():

    key = os.environ.get("KW_IDENTITY_KEY")

    if not key:
        raise RuntimeError("Identity encryption key is missing")

    return Fernet(key.encode())


def init_identity_documents():

    with connect_db() as conn:

        conn.executescript("""
            CREATE TABLE IF NOT EXISTS identity_documents (
                user_id INTEGER PRIMARY KEY,
                full_name TEXT NOT NULL,
                document_type TEXT NOT NULL,
                selfie BLOB NOT NULL,
                front_image BLOB NOT NULL,
                back_image BLOB,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id)
                    REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS identity_access_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                admin_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                action TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)
        conn.execute("""
            UPDATE verification_requests
            SET status = 'rejected',
                reason = 'يرجى تقديم وثائق الهوية'
            WHERE status = 'pending'
            AND user_id NOT IN (
                SELECT user_id
                FROM identity_documents
            )
        """)

def kw_encrypt_identity_image(upload):

    if not upload:
        raise ValueError("يرجى رفع الصورة المطلوبة")

    raw = upload.read(2 * 1024 * 1024 + 1)

    if len(raw) > 2 * 1024 * 1024:
        raise ValueError("حجم الصورة يجب ألا يتجاوز 2 MB")

    try:

        with Image.open(BytesIO(raw)) as image:

            if image.format not in ("JPEG", "PNG", "WEBP"):
                raise ValueError()

            if image.width * image.height > 20000000:
                raise ValueError()

            image = ImageOps.exif_transpose(image)
            image = image.convert("RGB")
            image.thumbnail((2000, 2000))

            output = BytesIO()

            image.save(
                output,
                format="JPEG",
                quality=92
            )

    except Exception:
        raise ValueError("الصورة غير صالحة")

    return kw_identity_cipher().encrypt(
        output.getvalue()
    )


@app.route("/api/identity/submit", methods=["POST"])
def kw_submit_identity():

    with connect_db() as conn:

        user = current_user(conn)

        if not user:
            return error("سجل الدخول أولاً", 401)

        if is_admin(user) or user["verified"]:
            return error("الحساب موثق بالفعل")

        full_name = request.form.get(
            "full_name", ""
        ).strip()

        document_type = request.form.get(
            "document_type", ""
        )

        if not 3 <= len(full_name) <= 150:
            return error("أدخل الاسم الكامل")

        if document_type not in ("id", "passport"):
            return error("اختر نوع الوثيقة")

        if request.form.get("consent") != "true":
            return error("يجب الموافقة على معالجة الوثائق")

        try:

            selfie = kw_encrypt_identity_image(
                request.files.get("selfie")
            )

            front = kw_encrypt_identity_image(
                request.files.get("front_image")
            )

            back = None

            if document_type == "id":

                back = kw_encrypt_identity_image(
                    request.files.get("back_image")
                )

            encrypted_name = kw_identity_cipher().encrypt(
                full_name.encode("utf-8")
            )

        except ValueError as exc:

            return error(str(exc))

        except Exception:

            return error("خدمة التوثيق غير متاحة حالياً", 503)

        conn.execute("BEGIN IMMEDIATE")

        fresh_user = current_user(conn)

        if not fresh_user or fresh_user["verified"]:
            return error("لا يمكن إرسال الطلب", 409)

        existing = conn.execute("""
            SELECT status FROM verification_requests
            WHERE user_id = ?
        """, (user["id"],)).fetchone()

        if existing and existing["status"] == "pending":

            return error("لديك طلب قيد المراجعة", 409)

        conn.execute("""
            INSERT INTO identity_documents (
                user_id, full_name, document_type,
                selfie, front_image, back_image
            )
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                full_name = excluded.full_name,
                document_type = excluded.document_type,
                selfie = excluded.selfie,
                front_image = excluded.front_image,
                back_image = excluded.back_image,
                created_at = CURRENT_TIMESTAMP
        """, (
            user["id"],
            encrypted_name,
            document_type,
            selfie,
            front,
            back
        ))

        conn.execute("""
            INSERT INTO verification_requests (
                user_id, reason, status
            )
            VALUES (?, ?, 'pending')
            ON CONFLICT(user_id) DO UPDATE SET
                reason = excluded.reason,
                status = 'pending',
                created_at = CURRENT_TIMESTAMP
        """, (
            user["id"],
            "طلب توثيق الهوية بالوثائق"
        ))

        manager = conn.execute("""
            SELECT id FROM users
            WHERE role = 'super_admin'
            AND username = '0101'
        """).fetchone()

        if manager:

            notify(
                conn,
                manager["id"],
                "وصل طلب توثيق هوية جديد"
            )

        return jsonify(
            success=True,
            message="تم إرسال طلب التوثيق بنجاح"
        )



@app.route("/api/admin/identity/<int:uid>/<kind>")
def kw_admin_identity_image(uid, kind):

    fields = {
        "selfie": "selfie",
        "front": "front_image",
        "back": "back_image"
    }

    if kind not in fields:
        return error("الوثيقة غير موجودة", 404)

    with connect_db() as conn:

        manager = current_user(conn)

        if not is_admin(manager):
            return error("غير مصرح لك", 403)

        document = conn.execute("""
            SELECT * FROM identity_documents
            WHERE user_id = ?
        """, (uid,)).fetchone()

        if not document:
            return error("الوثيقة غير موجودة", 404)

        encrypted = document[fields[kind]]

        if not encrypted:
            return error("الصورة غير موجودة", 404)

        try:

            content = kw_identity_cipher().decrypt(
                encrypted
            )

        except Exception:

            return error("تعذر فتح الوثيقة", 503)

        conn.execute("""
            INSERT INTO identity_access_log (
                admin_id, user_id, action
            )
            VALUES (?, ?, ?)
        """, (
            manager["id"],
            uid,
            "view_" + kind
        ))

        return Response(
            content,
            mimetype="image/jpeg",
            headers={
                "Cache-Control": "no-store, private",
                "X-Content-Type-Options": "nosniff",
                "Cross-Origin-Resource-Policy": "same-origin"
            }
        )


# KANANWORK - PRODUCTION MODE

def kw_disable_demo_accounts():

    if KW_DEMO_MODE:
        return

    with connect_db() as conn:

        conn.execute("""
            UPDATE users
            SET active = 0
            WHERE is_demo = 1
            AND username != '0101'
        """)


@app.before_request
def kw_disable_demo_payments():

    if request.method == "POST":

        if request.endpoint in {
            "wallet_deposit",
            "wallet_withdraw",
            "purchase_service",
            "accept_offer"
        }:

            return error(
                "الدفع الإلكتروني غير متاح حالياً",
                503
            )

@app.after_request
def kw_demo_notice(response):

    if KW_DEMO_MODE and response.mimetype == "text/html":

        html = response.get_data(as_text=True)

        notice = """
        <div style="position:fixed;bottom:0;left:0;
        right:0;background:#172554;color:white;
        text-align:center;padding:8px;z-index:99999">
        KananWork — نسخة عرض | بيانات وأموال محاكاة
        </div>
        """

        response.set_data(
            html.replace("</body>", notice + "</body>")
        )

    return response


def kw_seed_marketplace():

    if not KW_DEMO_MODE:
        return

    import random
    import base64
    from PIL import Image, ImageDraw
    from io import BytesIO

    rng = random.Random(2026)

    first_names = [
        "أحمد", "محمد", "عمر", "يوسف", "خالد",
        "علي", "محمود", "سامي", "كريم", "حسن",
        "سارة", "نور", "ريم", "ليان", "مريم",
        "هبة", "آية", "ملك", "رنا", "دانا"
    ]

    last_names = [
        "خالد", "محمود", "حسن", "سليم",
        "منصور", "علي", "أحمد", "ناصر"
    ]

    locations = [
        ("فلسطين", "غزة"),
        ("الأردن", "عمان"),
        ("مصر", "القاهرة"),
        ("السعودية", "الرياض"),
        ("الإمارات", "دبي"),
        ("المغرب", "الرباط"),
        ("تركيا", "إسطنبول"),
        ("قطر", "الدوحة"),
        ("تونس", "تونس"),
        ("الجزائر", "الجزائر")
    ]

    jobs = [
        ("برمجة وتطوير", "تطوير موقع إلكتروني",
         "HTML, CSS, JavaScript"),
        ("برمجة وتطوير", "تطوير تطبيق ويب",
         "Python, Flask, SQL"),
        ("تصميم", "تصميم هوية بصرية",
         "Figma, Photoshop"),
        ("تسويق", "إدارة حملة تسويقية",
         "Marketing, SEO"),
        ("كتابة وترجمة", "ترجمة وكتابة محتوى",
         "Arabic, English, Writing"),
        ("إدخال بيانات", "تحليل وتنظيم البيانات",
         "Excel, Power BI"),
        ("تصميم", "تصميم واجهة مستخدم",
         "UI/UX, Figma"),
        ("برمجة وتطوير", "إنشاء متجر إلكتروني",
         "JavaScript, E-commerce"),
        ("تصميم", "مونتاج فيديو احترافي",
         "Video Editing"),
        ("برمجة وتطوير", "تطوير لوحة تحكم",
         "Python, SQL, JavaScript")
    ]

    industries = [
        "شركة تقنية", "متجر ملابس",
        "شركة عقارية", "مطعم",
        "أكاديمية تعليمية", "شركة تسويق",
        "متجر إلكتروني", "مؤسسة تدريب",
        "شركة استشارات", "مكتب هندسي"
    ]

    def make_avatar(i):

        color = (
            rng.randint(40, 180),
            rng.randint(40, 180),
            rng.randint(40, 180)
        )

        image = Image.new("RGB", (160, 160), color)
        draw = ImageDraw.Draw(image)

        draw.ellipse(
            (53, 25, 107, 79),
            fill="white"
        )

        draw.ellipse(
            (30, 90, 130, 190),
            fill="white"
        )

        buffer = BytesIO()
        image.save(buffer, format="PNG")

        return (
            "data:image/png;base64,"
            + base64.b64encode(
                buffer.getvalue()
            ).decode()
        )

    with connect_db() as conn:

        conn.execute("BEGIN IMMEDIATE")

        conn.execute("""
            CREATE TABLE IF NOT EXISTS kw_seed_status (
                name TEXT PRIMARY KEY
            )
        """)

        if conn.execute("""
            SELECT 1 FROM kw_seed_status
            WHERE name = 'marketplace_50_v1'
        """).fetchone():
            return

        if conn.execute("""
            SELECT COUNT(*) FROM users
            WHERE username != '0101'
        """).fetchone()[0]:
            raise RuntimeError(
                "Use an empty demo database."
            )

        users = []
        freelancers = []
        clients = []

        for i in range(50):

            name = (
                first_names[i % len(first_names)]
                + " "
                + last_names[i // len(first_names)
                             + i % 3]
            )

            country, city = locations[i % 10]

            category, job, skills = jobs[i % 10]

            role = (
                "freelancer" if i < 30
                else "client" if i < 45
                else "both"
               )

            cursor = conn.execute("""
                INSERT INTO users (
                    name, username, email,
                    password, role, account_type,
                    country, city, bio, skills,
                    avatar, commission, active,
                    is_demo, verified,
                    profile_completed
                )
                VALUES (
                    ?, ?, ?, ?, 'staff', ?,
                    ?, ?, ?, ?, ?, 5, 1,
                    0, 0, 1
                )
            """, (
                name,
                f"sample_{i+1:03}",
                f"sample{i+1}@example.invalid",
                generate_password_hash(
                    secrets.token_urlsafe(32)
                ),
                role,
                country,
                city,
                f"مهتم بمجال {category} والعمل الحر",
                skills,
                make_avatar(i)
            ))

            uid = cursor.lastrowid
            users.append(uid)

            if role in ("freelancer", "both"):
                freelancers.append(uid)

            if role in ("client", "both"):
                clients.append(uid)

            ensure_wallet(conn, uid)

            amount = 1000000

            conn.execute("""
                UPDATE wallets
                SET balance = ?
                WHERE user_id = ?
            """, (amount, uid))

            record_transaction(
                conn, uid, "deposit",
                amount, "إيداع محاكاة"
            )

            conn.execute("""
                INSERT INTO financial_requests (
                    user_id, type, amount,
                    method, status, processed_at
                )
                VALUES (
                    ?, 'deposit', ?,
                    'simulation', 'approved',
                    CURRENT_TIMESTAMP
                )
            """, (uid, amount))

        for i in range(130):

            owner = clients[i % len(clients)]

            category, title, skills = jobs[i % 10]

            industry = industries[(i // 10) % 10]

            budget = rng.randint(50, 400)
            duration = rng.randint(3, 30)

            cursor = conn.execute("""
                INSERT INTO projects (
                    owner_id, title, description,
                    category, skills,
                    budget_min, budget_max,
                    duration, status
                )
                VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, 'open'
                )
            """, (
                owner,
                f"{title} لصالح {industry} - {i+1}",
                f"مطلوب مستقل لتنفيذ {title} "
                f"لصالح {industry} بجودة عالية.",
                category,
                skills,
                budget,
                budget * 2,
                duration
            ))

            pid = cursor.lastrowid

            candidates = rng.sample(
              [u for u in freelancers if u != owner],
              3 if i < 90 else 2
            )

            offer_ids = []

            for uid in candidates:

                offer = conn.execute("""
                    INSERT INTO offers (
                        project_id, user_id,
                        price, duration,
                        description, status
                    )
                    VALUES (?, ?, ?, ?, ?, 'pending')
                """, (
                    pid, uid,
                    rng.randint(budget, budget * 2),
                    duration,
                    "يمكنني تنفيذ المشروع "
                    "وفق المتطلبات والمدة المحددة."
                ))

                offer_ids.append(offer.lastrowid)

            if i >= 100:

                offer = conn.execute("""
                    SELECT o.*, p.owner_id
                    FROM offers o
                    JOIN projects p
                    ON p.id = o.project_id
                    WHERE o.id = ?
                """, (offer_ids[0],)).fetchone()

                failure = kw_hold_project_payment(
                    conn, offer
                )

                if failure:
                    raise RuntimeError(failure)

                status = (
                   "in_progress" if i < 110
                   else "completed"
                 )

                conn.execute("""
                    UPDATE offers SET status = 'rejected'
                    WHERE project_id = ?
                """, (pid,))

                conn.execute("""
                    UPDATE offers SET status = 'accepted'
                    WHERE id = ?
                """, (offer["id"],))

                conn.execute("""
                    UPDATE projects
                    SET status = ?, freelancer_id = ?
                    WHERE id = ?
                """, (status, offer["user_id"], pid))

                if status == "completed":

                    failure = kw_release_project_payment(
                        conn, pid
                    )

                    if failure:
                        raise RuntimeError(failure)

                    for reviewer, target in [
                        (owner, offer["user_id"]),
                        (offer["user_id"], owner)
                    ]:

                        conn.execute("""
                            INSERT INTO freelance_reviews (
                                project_id, reviewer_id,
                                user_id, rating, comment
                            )
                            VALUES (?, ?, ?, ?, ?)
                        """, (
                            pid, reviewer, target,
                            rng.randint(3, 5),
                            "تجربة عمل جيدة وتواصل واضح."
                        ))

        for i in range(70):

            uid = freelancers[i % len(freelancers)]

            category, title, skills = jobs[i % 10]

            conn.execute("""
                INSERT INTO services (
                    owner_id, title, description,
                    category, price, duration
                )
                VALUES (?, ?, ?, ?, ?, ?)
            """, (
                uid,
                f"{title} - {i+1}",
                f"خدمة متخصصة باستخدام {skills}",
                category,
                rng.randint(10, 200),
                rng.randint(1, 14)
            ))

        conn.execute("""
            INSERT INTO kw_seed_status
            VALUES ('marketplace_50_v1')
        """)

        print("50 users, 130 projects, 350 offers, 70 services ready.")


def init_offer_attachments():

    with connect_db() as conn:

        columns = {
            row["name"]
            for row in conn.execute(
                "PRAGMA table_info(offers)"
            )
        }

        if "image" not in columns:

            conn.execute("""
                ALTER TABLE offers
                ADD COLUMN image TEXT DEFAULT ''
            """)

        if "link" not in columns:

            conn.execute("""
                ALTER TABLE offers
                ADD COLUMN link TEXT DEFAULT ''
            """)






if __name__ == "__main__":
    init_db()
    advanced_init()
    init_finance()
    init_marketplace_v2()
    init_kw_security()
    init_service_orders()
    init_project_payments()
    init_performance_indexes()
    init_identity_documents()
    kw_disable_demo_accounts()  
    kw_seed_marketplace()      
    init_offer_attachments()
    app.run(host="127.0.0.1", port=5000, debug=True)    