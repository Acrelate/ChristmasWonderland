from __future__ import annotations

import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path
from typing import Any

from flask import Flask, g, jsonify, request


BASE_DIR = Path(__file__).resolve().parent
DATABASE_PATH = BASE_DIR / "pet_adoption.db"


app = Flask(__name__, static_url_path="", static_folder=".")
app.config["JSON_AS_ASCII"] = False


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        connection = sqlite3.connect(DATABASE_PATH)
        connection.row_factory = sqlite3.Row
        g.db = connection
    return g.db


@app.teardown_appcontext
def close_db(_: BaseException | None) -> None:
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db() -> None:
    db = sqlite3.connect(DATABASE_PATH)
    with closing(db.cursor()) as cursor:
        cursor.executescript(
            """
            CREATE TABLE IF NOT EXISTS pets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                species TEXT NOT NULL,
                breed TEXT NOT NULL,
                age_group TEXT NOT NULL,
                age_text TEXT NOT NULL,
                gender TEXT NOT NULL,
                city TEXT NOT NULL,
                personality TEXT NOT NULL,
                health_status TEXT NOT NULL,
                description TEXT NOT NULL,
                image_url TEXT NOT NULL,
                featured INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'available'
            );

            CREATE TABLE IF NOT EXISTS adoption_applications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                pet_id INTEGER NOT NULL,
                applicant_name TEXT NOT NULL,
                phone TEXT NOT NULL,
                email TEXT NOT NULL,
                city TEXT NOT NULL,
                housing TEXT NOT NULL,
                experience TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (pet_id) REFERENCES pets (id)
            );

            CREATE TABLE IF NOT EXISTS volunteer_applications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT NOT NULL,
                email TEXT NOT NULL,
                city TEXT NOT NULL,
                availability TEXT NOT NULL,
                skills TEXT NOT NULL,
                motivation TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS newsletter_subscriptions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            );
            """
        )

        existing_pet_count = cursor.execute("SELECT COUNT(*) FROM pets").fetchone()[0]
        if existing_pet_count == 0:
            cursor.executemany(
                """
                INSERT INTO pets (
                    name, species, breed, age_group, age_text, gender, city,
                    personality, health_status, description, image_url, featured, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        "金豆",
                        "dog",
                        "金毛犬",
                        "young",
                        "1岁",
                        "公",
                        "上海",
                        "friendly,playful,smart",
                        "已完成体检、疫苗和驱虫",
                        "亲人又稳定，喜欢和小朋友互动，适合希望拥有第一只家庭犬的领养人。",
                        "https://images.unsplash.com/photo-1518717758536-85ae29035b6d?auto=format&fit=crop&w=900&q=80",
                        1,
                        "available",
                    ),
                    (
                        "奶糖",
                        "cat",
                        "英短混血",
                        "adult",
                        "3岁",
                        "母",
                        "杭州",
                        "calm,friendly,indoor",
                        "已绝育，适应室内生活",
                        "安静黏人，适合喜欢陪伴型猫咪、作息稳定的家庭。",
                        "https://images.unsplash.com/photo-1511044568932-338cba0ad803?auto=format&fit=crop&w=900&q=80",
                        1,
                        "available",
                    ),
                    (
                        "奥利奥",
                        "dog",
                        "边牧混血",
                        "adult",
                        "4岁",
                        "公",
                        "苏州",
                        "energetic,smart,trainable",
                        "运动量高，身体健康",
                        "学习能力很强，需要每日遛狗和互动训练，适合有精力的主人。",
                        "https://images.unsplash.com/photo-1548199973-03cce0bbc87b?auto=format&fit=crop&w=900&q=80",
                        0,
                        "available",
                    ),
                    (
                        "小满",
                        "cat",
                        "橘猫",
                        "young",
                        "10个月",
                        "母",
                        "南京",
                        "playful,curious,friendly",
                        "已接种核心疫苗",
                        "好奇心强，熟悉环境后会非常活跃，适合愿意花时间陪玩的家庭。",
                        "https://images.unsplash.com/photo-1574158622682-e40e69881006?auto=format&fit=crop&w=900&q=80",
                        0,
                        "available",
                    ),
                    (
                        "十一",
                        "dog",
                        "柴犬",
                        "senior",
                        "8岁",
                        "母",
                        "北京",
                        "calm,independent,gentle",
                        "需要定期关节保养",
                        "性格沉稳，散步节奏慢，更适合安静、有耐心的成年领养人。",
                        "https://images.unsplash.com/photo-1525253086316-d0c936c814f8?auto=format&fit=crop&w=900&q=80",
                        1,
                        "available",
                    ),
                    (
                        "云朵",
                        "cat",
                        "布偶混血",
                        "baby",
                        "4个月",
                        "公",
                        "成都",
                        "sweet,indoor,people-oriented",
                        "已完成首针免疫",
                        "喜欢被抱和被梳毛，适合第一次养猫并愿意做科学喂养的新手。",
                        "https://images.unsplash.com/photo-1519052537078-e6302a4968d4?auto=format&fit=crop&w=900&q=80",
                        0,
                        "available",
                    ),
                ],
            )
    db.commit()
    db.close()


def row_to_pet(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "species": row["species"],
        "breed": row["breed"],
        "ageGroup": row["age_group"],
        "ageText": row["age_text"],
        "gender": row["gender"],
        "city": row["city"],
        "personality": row["personality"].split(","),
        "healthStatus": row["health_status"],
        "description": row["description"],
        "imageUrl": row["image_url"],
        "featured": bool(row["featured"]),
        "status": row["status"],
    }


def row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {key: row[key] for key in row.keys()}


@app.get("/")
def index() -> Any:
    return app.send_static_file("index.html")


@app.get("/admin")
def admin() -> Any:
    return app.send_static_file("admin.html")


@app.get("/api/health")
def health_check() -> Any:
    return jsonify({"status": "ok", "timestamp": datetime.utcnow().isoformat()})


@app.get("/api/admin/database")
def get_database_info() -> Any:
    return jsonify(
        {
            "path": str(DATABASE_PATH),
            "exists": DATABASE_PATH.exists(),
            "sizeBytes": DATABASE_PATH.stat().st_size if DATABASE_PATH.exists() else 0,
        }
    )


@app.get("/api/stats")
def get_stats() -> Any:
    db = get_db()
    pet_count = db.execute("SELECT COUNT(*) FROM pets WHERE status = 'available'").fetchone()[0]
    adoption_count = db.execute("SELECT COUNT(*) FROM adoption_applications").fetchone()[0]
    volunteer_count = db.execute("SELECT COUNT(*) FROM volunteer_applications").fetchone()[0]
    subscription_count = db.execute("SELECT COUNT(*) FROM newsletter_subscriptions").fetchone()[0]

    return jsonify(
        {
            "availablePets": pet_count,
            "submittedApplications": adoption_count,
            "volunteers": max(volunteer_count, 24),
            "subscribers": max(subscription_count, 180),
        }
    )


@app.get("/api/pets")
def list_pets() -> Any:
    species = request.args.get("species", "").strip()
    age_group = request.args.get("age_group", "").strip()
    personality = request.args.get("personality", "").strip()
    city = request.args.get("city", "").strip()
    featured = request.args.get("featured", "").strip()

    query = "SELECT * FROM pets WHERE status = 'available'"
    params: list[Any] = []

    if species:
        query += " AND species = ?"
        params.append(species)
    if age_group:
        query += " AND age_group = ?"
        params.append(age_group)
    if personality:
        query += " AND personality LIKE ?"
        params.append(f"%{personality}%")
    if city:
        query += " AND city = ?"
        params.append(city)
    if featured == "true":
        query += " AND featured = 1"

    query += " ORDER BY featured DESC, id DESC"
    rows = get_db().execute(query, params).fetchall()
    return jsonify([row_to_pet(row) for row in rows])


@app.get("/api/pets/<int:pet_id>")
def get_pet(pet_id: int) -> Any:
    row = get_db().execute("SELECT * FROM pets WHERE id = ?", (pet_id,)).fetchone()
    if row is None:
        return jsonify({"message": "未找到对应宠物"}), 404
    return jsonify(row_to_pet(row))


@app.get("/api/admin/adoptions")
def list_adoption_applications() -> Any:
    rows = get_db().execute(
        """
        SELECT
            adoption_applications.id,
            adoption_applications.pet_id,
            pets.name AS pet_name,
            adoption_applications.applicant_name,
            adoption_applications.phone,
            adoption_applications.email,
            adoption_applications.city,
            adoption_applications.housing,
            adoption_applications.experience,
            adoption_applications.message,
            adoption_applications.created_at
        FROM adoption_applications
        JOIN pets ON pets.id = adoption_applications.pet_id
        ORDER BY adoption_applications.id DESC
        """
    ).fetchall()
    return jsonify([row_to_dict(row) for row in rows])


@app.get("/api/admin/pets")
def admin_list_pets() -> Any:
    rows = get_db().execute("SELECT * FROM pets ORDER BY id DESC").fetchall()
    return jsonify([row_to_pet(row) for row in rows])


@app.post("/api/admin/pets")
def admin_create_pet() -> Any:
    payload = request.get_json(silent=True) or {}
    missing_field = validate_required(
        payload,
        [
            "name",
            "species",
            "breed",
            "ageGroup",
            "ageText",
            "gender",
            "city",
            "personality",
            "healthStatus",
            "description",
            "imageUrl",
        ],
    )
    if missing_field:
        return jsonify({"message": f"字段 {missing_field} 不能为空"}), 400

    pet = normalize_pet_payload(payload)
    db = get_db()
    cursor = db.execute(
        """
        INSERT INTO pets (
            name, species, breed, age_group, age_text, gender, city,
            personality, health_status, description, image_url, featured, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            pet["name"],
            pet["species"],
            pet["breed"],
            pet["age_group"],
            pet["age_text"],
            pet["gender"],
            pet["city"],
            pet["personality"],
            pet["health_status"],
            pet["description"],
            pet["image_url"],
            pet["featured"],
            pet["status"],
        ),
    )
    db.commit()
    row = db.execute("SELECT * FROM pets WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return jsonify({"message": "宠物已新增", "item": row_to_pet(row)}), 201


@app.put("/api/admin/pets/<int:pet_id>")
def admin_update_pet(pet_id: int) -> Any:
    payload = request.get_json(silent=True) or {}
    existing = get_db().execute("SELECT id FROM pets WHERE id = ?", (pet_id,)).fetchone()
    if existing is None:
        return jsonify({"message": "宠物不存在"}), 404

    missing_field = validate_required(
        payload,
        [
            "name",
            "species",
            "breed",
            "ageGroup",
            "ageText",
            "gender",
            "city",
            "personality",
            "healthStatus",
            "description",
            "imageUrl",
        ],
    )
    if missing_field:
        return jsonify({"message": f"字段 {missing_field} 不能为空"}), 400

    pet = normalize_pet_payload(payload)
    db = get_db()
    db.execute(
        """
        UPDATE pets
        SET name = ?, species = ?, breed = ?, age_group = ?, age_text = ?,
            gender = ?, city = ?, personality = ?, health_status = ?,
            description = ?, image_url = ?, featured = ?, status = ?
        WHERE id = ?
        """,
        (
            pet["name"],
            pet["species"],
            pet["breed"],
            pet["age_group"],
            pet["age_text"],
            pet["gender"],
            pet["city"],
            pet["personality"],
            pet["health_status"],
            pet["description"],
            pet["image_url"],
            pet["featured"],
            pet["status"],
            pet_id,
        ),
    )
    db.commit()
    row = db.execute("SELECT * FROM pets WHERE id = ?", (pet_id,)).fetchone()
    return jsonify({"message": "宠物已更新", "item": row_to_pet(row)})


@app.delete("/api/admin/pets/<int:pet_id>")
def admin_delete_pet(pet_id: int) -> Any:
    db = get_db()
    existing = db.execute("SELECT id FROM pets WHERE id = ?", (pet_id,)).fetchone()
    if existing is None:
        return jsonify({"message": "宠物不存在"}), 404

    linked_applications = db.execute(
        "SELECT COUNT(*) FROM adoption_applications WHERE pet_id = ?", (pet_id,)
    ).fetchone()[0]
    if linked_applications:
        return jsonify({"message": "该宠物已有领养申请，不能直接删除；可以把状态改为 unavailable"}), 409

    db.execute("DELETE FROM pets WHERE id = ?", (pet_id,))
    db.commit()
    return jsonify({"message": "宠物已删除"})


@app.get("/api/admin/volunteers")
def list_volunteer_applications() -> Any:
    rows = get_db().execute(
        """
        SELECT id, name, phone, email, city, availability, skills, motivation, created_at
        FROM volunteer_applications
        ORDER BY id DESC
        """
    ).fetchall()
    return jsonify([row_to_dict(row) for row in rows])


@app.post("/api/admin/volunteers")
def admin_create_volunteer() -> Any:
    return create_volunteer_application()


@app.put("/api/admin/volunteers/<int:volunteer_id>")
def admin_update_volunteer(volunteer_id: int) -> Any:
    payload = request.get_json(silent=True) or {}
    missing_field = validate_required(
        payload, ["name", "phone", "email", "city", "availability", "skills", "motivation"]
    )
    if missing_field:
        return jsonify({"message": f"字段 {missing_field} 不能为空"}), 400

    db = get_db()
    existing = db.execute(
        "SELECT id FROM volunteer_applications WHERE id = ?", (volunteer_id,)
    ).fetchone()
    if existing is None:
        return jsonify({"message": "志愿者记录不存在"}), 404

    db.execute(
        """
        UPDATE volunteer_applications
        SET name = ?, phone = ?, email = ?, city = ?, availability = ?, skills = ?, motivation = ?
        WHERE id = ?
        """,
        (
            payload["name"].strip(),
            payload["phone"].strip(),
            payload["email"].strip(),
            payload["city"].strip(),
            payload["availability"].strip(),
            payload["skills"].strip(),
            payload["motivation"].strip(),
            volunteer_id,
        ),
    )
    db.commit()
    return jsonify({"message": "志愿者记录已更新"})


@app.delete("/api/admin/volunteers/<int:volunteer_id>")
def admin_delete_volunteer(volunteer_id: int) -> Any:
    db = get_db()
    cursor = db.execute("DELETE FROM volunteer_applications WHERE id = ?", (volunteer_id,))
    db.commit()
    if cursor.rowcount == 0:
        return jsonify({"message": "志愿者记录不存在"}), 404
    return jsonify({"message": "志愿者记录已删除"})


@app.get("/api/admin/subscriptions")
def list_subscriptions() -> Any:
    rows = get_db().execute(
        """
        SELECT id, email, created_at
        FROM newsletter_subscriptions
        ORDER BY id DESC
        """
    ).fetchall()
    return jsonify([row_to_dict(row) for row in rows])


@app.post("/api/admin/subscriptions")
def admin_create_subscription() -> Any:
    return create_subscription()


@app.put("/api/admin/subscriptions/<int:subscription_id>")
def admin_update_subscription(subscription_id: int) -> Any:
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email", "")).strip()
    if not email:
        return jsonify({"message": "邮箱不能为空"}), 400

    db = get_db()
    existing = db.execute(
        "SELECT id FROM newsletter_subscriptions WHERE id = ?", (subscription_id,)
    ).fetchone()
    if existing is None:
        return jsonify({"message": "订阅记录不存在"}), 404

    try:
        db.execute(
            "UPDATE newsletter_subscriptions SET email = ? WHERE id = ?",
            (email, subscription_id),
        )
        db.commit()
    except sqlite3.IntegrityError:
        return jsonify({"message": "这个邮箱已经存在"}), 409

    return jsonify({"message": "订阅记录已更新"})


@app.delete("/api/admin/subscriptions/<int:subscription_id>")
def admin_delete_subscription(subscription_id: int) -> Any:
    db = get_db()
    cursor = db.execute("DELETE FROM newsletter_subscriptions WHERE id = ?", (subscription_id,))
    db.commit()
    if cursor.rowcount == 0:
        return jsonify({"message": "订阅记录不存在"}), 404
    return jsonify({"message": "订阅记录已删除"})


@app.post("/api/admin/adoptions")
def admin_create_adoption() -> Any:
    return create_adoption_application()


@app.put("/api/admin/adoptions/<int:application_id>")
def admin_update_adoption(application_id: int) -> Any:
    payload = request.get_json(silent=True) or {}
    missing_field = validate_required(
        payload,
        ["petId", "applicantName", "phone", "email", "city", "housing", "experience", "message"],
    )
    if missing_field:
        return jsonify({"message": f"字段 {missing_field} 不能为空"}), 400

    db = get_db()
    existing = db.execute(
        "SELECT id FROM adoption_applications WHERE id = ?", (application_id,)
    ).fetchone()
    if existing is None:
        return jsonify({"message": "领养申请不存在"}), 404

    pet = db.execute("SELECT id FROM pets WHERE id = ?", (payload["petId"],)).fetchone()
    if pet is None:
        return jsonify({"message": "申请的宠物不存在"}), 404

    db.execute(
        """
        UPDATE adoption_applications
        SET pet_id = ?, applicant_name = ?, phone = ?, email = ?, city = ?,
            housing = ?, experience = ?, message = ?
        WHERE id = ?
        """,
        (
            payload["petId"],
            payload["applicantName"].strip(),
            payload["phone"].strip(),
            payload["email"].strip(),
            payload["city"].strip(),
            payload["housing"].strip(),
            payload["experience"].strip(),
            payload["message"].strip(),
            application_id,
        ),
    )
    db.commit()
    return jsonify({"message": "领养申请已更新"})


@app.delete("/api/admin/adoptions/<int:application_id>")
def admin_delete_adoption(application_id: int) -> Any:
    db = get_db()
    cursor = db.execute("DELETE FROM adoption_applications WHERE id = ?", (application_id,))
    db.commit()
    if cursor.rowcount == 0:
        return jsonify({"message": "领养申请不存在"}), 404
    return jsonify({"message": "领养申请已删除"})


def validate_required(payload: dict[str, Any], fields: list[str]) -> str | None:
    for field in fields:
        if not str(payload.get(field, "")).strip():
            return field
    return None


def normalize_pet_payload(payload: dict[str, Any]) -> dict[str, Any]:
    personality = payload.get("personality", "")
    if isinstance(personality, list):
        personality = ",".join(str(item).strip() for item in personality if str(item).strip())

    return {
        "name": str(payload.get("name", "")).strip(),
        "species": str(payload.get("species", "")).strip(),
        "breed": str(payload.get("breed", "")).strip(),
        "age_group": str(payload.get("ageGroup", payload.get("age_group", ""))).strip(),
        "age_text": str(payload.get("ageText", payload.get("age_text", ""))).strip(),
        "gender": str(payload.get("gender", "")).strip(),
        "city": str(payload.get("city", "")).strip(),
        "personality": str(personality).strip(),
        "health_status": str(payload.get("healthStatus", payload.get("health_status", ""))).strip(),
        "description": str(payload.get("description", "")).strip(),
        "image_url": str(payload.get("imageUrl", payload.get("image_url", ""))).strip(),
        "featured": 1 if payload.get("featured") in [True, 1, "1", "true", "True"] else 0,
        "status": str(payload.get("status", "available")).strip() or "available",
    }


@app.post("/api/adoptions")
def create_adoption_application() -> Any:
    payload = request.get_json(silent=True) or {}
    missing_field = validate_required(
        payload,
        ["petId", "applicantName", "phone", "email", "city", "housing", "experience", "message"],
    )
    if missing_field:
        return jsonify({"message": f"字段 {missing_field} 不能为空"}), 400

    db = get_db()
    pet = db.execute("SELECT id, name FROM pets WHERE id = ?", (payload["petId"],)).fetchone()
    if pet is None:
        return jsonify({"message": "申请的宠物不存在"}), 404

    db.execute(
        """
        INSERT INTO adoption_applications (
            pet_id, applicant_name, phone, email, city, housing,
            experience, message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            payload["petId"],
            payload["applicantName"].strip(),
            payload["phone"].strip(),
            payload["email"].strip(),
            payload["city"].strip(),
            payload["housing"].strip(),
            payload["experience"].strip(),
            payload["message"].strip(),
            datetime.now().isoformat(timespec="seconds"),
        ),
    )
    db.commit()
    return jsonify({"message": f"已收到你对 {pet['name']} 的领养申请，我们会尽快联系你。"}), 201


@app.post("/api/volunteers")
def create_volunteer_application() -> Any:
    payload = request.get_json(silent=True) or {}
    missing_field = validate_required(
        payload, ["name", "phone", "email", "city", "availability", "skills", "motivation"]
    )
    if missing_field:
        return jsonify({"message": f"字段 {missing_field} 不能为空"}), 400

    db = get_db()
    db.execute(
        """
        INSERT INTO volunteer_applications (
            name, phone, email, city, availability, skills, motivation, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            payload["name"].strip(),
            payload["phone"].strip(),
            payload["email"].strip(),
            payload["city"].strip(),
            payload["availability"].strip(),
            payload["skills"].strip(),
            payload["motivation"].strip(),
            datetime.now().isoformat(timespec="seconds"),
        ),
    )
    db.commit()
    return jsonify({"message": "志愿者申请已提交，感谢你愿意加入我们。"}), 201


@app.post("/api/subscriptions")
def create_subscription() -> Any:
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email", "")).strip()
    if not email:
        return jsonify({"message": "邮箱不能为空"}), 400

    db = get_db()
    try:
        db.execute(
            "INSERT INTO newsletter_subscriptions (email, created_at) VALUES (?, ?)",
            (email, datetime.now().isoformat(timespec="seconds")),
        )
        db.commit()
    except sqlite3.IntegrityError:
        return jsonify({"message": "这个邮箱已经订阅过了"}), 409

    return jsonify({"message": "订阅成功，后续有新救助和开放领养信息会第一时间通知你。"}), 201


if __name__ == "__main__":
    init_db()
    app.run(debug=True, use_reloader=False)
