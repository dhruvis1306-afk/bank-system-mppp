from datetime import datetime
from flask import Flask, jsonify, request, send_from_directory
from uuid import uuid4
from urllib.parse import urlparse, parse_qs

app = Flask(__name__, static_folder=".", static_url_path="")

state = {
    "user": {"name": "John"},
    "primary_account_type": "savings",
    "accounts": {"savings": 0, "current": 0},
    "lockers": [
        {
            "id": 1,
            "name": "Travel Fund",
            "target_amount": 100000,
            "saved_amount": 30000,
            "deadline": "2026-08-21",
            "lock_type": "strict",
        },
        {
            "id": 2,
            "name": "Laptop Fund",
            "target_amount": 90000,
            "saved_amount": 36000,
            "deadline": "2026-06-14",
            "lock_type": "flexible",
        },
    ],
    "shared_lockers": [
        {
            "id": 1,
            "name": "Family Vacation",
            "members": ["Vedang", "Aarav", "Mira"],
            "contribution": 54000,
            "invites": [],
        },
        {
            "id": 2,
            "name": "Office Team Party",
            "members": ["Nikhil", "Ravi", "Zara", "Ishita"],
            "contribution": 22800,
            "invites": [],
        },
    ],
    "transactions": [],
    "ai_insights": [
        "You can save ₹2000 this week by reducing dining delivery orders.",
        "Move 8% of your monthly salary to Smart Lockers for faster goal completion.",
        "Reduce food expenses by planning weekday meals in advance.",
    ],
}


@app.route("/")
def root():
    return send_from_directory(".", "index.html")


@app.route("/api/data")
def get_data():
    return jsonify(state)


@app.route("/api/session/init", methods=["POST"])
def start_session():
    payload = request.get_json(force=True)
    name = payload.get("name") or "Customer"
    account_type = payload.get("account_type") or "savings"
    amount = int(payload.get("amount") or 0)

    state["user"]["name"] = name
    state["primary_account_type"] = account_type
    state["accounts"] = {"savings": 0, "current": 0}
    if account_type in state["accounts"]:
        state["accounts"][account_type] = amount

    state["transactions"].clear()
    if amount > 0:
        state["transactions"].insert(
            0,
            {
                "date": datetime.now().strftime("%Y-%m-%d"),
                "amount": amount,
                "type": "credit",
                "status": "Completed",
            },
        )
    return jsonify(state)


@app.route("/api/lockers", methods=["POST"])
def create_locker():
    payload = request.get_json(force=True)
    new_id = max((locker["id"] for locker in state["lockers"]), default=0) + 1
    locker = {
        "id": new_id,
        "name": payload["name"],
        "target_amount": int(payload["target_amount"]),
        "saved_amount": 0,
        "deadline": payload["deadline"],
        "lock_type": payload["lock_type"],
    }
    state["lockers"].insert(0, locker)
    state["transactions"].insert(
        0,
        {
            "date": datetime.now().strftime("%Y-%m-%d"),
            "amount": 0,
            "type": "credit",
            "status": "Completed",
        },
    )
    return jsonify(locker), 201


def update_locker_amount(locker_id, amount, operation):
    locker = next((item for item in state["lockers"] if item["id"] == locker_id), None)
    if not locker:
        return jsonify({"error": "Locker not found"}), 404
    if amount <= 0:
        return jsonify({"error": "Amount must be greater than zero"}), 400

    primary = state.get("primary_account_type", "savings")

    if operation == "add":
        if amount > state["accounts"][primary]:
            return jsonify({"error": "Insufficient account balance"}), 400
        locker["saved_amount"] += amount
        state["accounts"][primary] -= amount
        tx_type = "debit"
    else:
        if amount > locker["saved_amount"]:
            return jsonify({"error": "Insufficient locker balance"}), 400
        locker["saved_amount"] -= amount
        state["accounts"][primary] += amount
        tx_type = "credit"

    state["transactions"].insert(
        0,
        {
            "date": datetime.now().strftime("%Y-%m-%d"),
            "amount": amount,
            "type": tx_type,
            "status": "Completed",
        },
    )
    return jsonify(locker)


@app.route("/api/lockers/<int:locker_id>/add", methods=["POST"])
def add_to_locker(locker_id):
    payload = request.get_json(force=True)
    return update_locker_amount(locker_id, int(payload["amount"]), "add")


@app.route("/api/lockers/<int:locker_id>/withdraw", methods=["POST"])
def withdraw_from_locker(locker_id):
    payload = request.get_json(force=True)
    return update_locker_amount(locker_id, int(payload["amount"]), "withdraw")


@app.route("/api/accounts/deposit", methods=["POST"])
def deposit_to_account():
    payload = request.get_json(force=True)
    amount = int(payload.get("amount") or 0)
    account_type = payload.get("account_type") or state.get("primary_account_type", "savings")
    if account_type not in state["accounts"]:
        return jsonify({"error": "Invalid account type"}), 400
    if amount <= 0:
        return jsonify({"error": "Amount must be greater than zero"}), 400

    state["accounts"][account_type] += amount
    state["transactions"].insert(
        0,
        {
            "date": datetime.now().strftime("%Y-%m-%d"),
            "amount": amount,
            "type": "credit",
            "status": "Completed",
        },
    )
    return jsonify(state["accounts"])


@app.route("/api/accounts/transfer", methods=["POST"])
def transfer_from_account():
    payload = request.get_json(force=True)
    amount = int(payload.get("amount") or 0)
    account_type = payload.get("account_type") or state.get("primary_account_type", "savings")
    if account_type not in state["accounts"]:
        return jsonify({"error": "Invalid account type"}), 400
    if amount <= 0:
        return jsonify({"error": "Amount must be greater than zero"}), 400

    if amount > state["accounts"][account_type]:
        return jsonify({"error": "Insufficient account balance"}), 400

    state["accounts"][account_type] -= amount
    state["transactions"].insert(
        0,
        {
            "date": datetime.now().strftime("%Y-%m-%d"),
            "amount": amount,
            "type": "debit",
            "status": "Completed",
        },
    )
    return jsonify(state["accounts"])


@app.route("/api/accounts/manage", methods=["POST"])
def manage_account():
    payload = request.get_json(force=True)
    account_type = payload.get("account_type")
    amount = int(payload.get("amount") or 0)
    make_primary = bool(payload.get("make_primary"))

    if account_type not in state["accounts"]:
        return jsonify({"error": "Invalid account type"}), 400
    if amount < 0:
        return jsonify({"error": "Amount cannot be negative"}), 400

    state["accounts"][account_type] += amount
    if make_primary:
        state["primary_account_type"] = account_type

    if amount > 0:
        state["transactions"].insert(
            0,
            {
                "date": datetime.now().strftime("%Y-%m-%d"),
                "amount": amount,
                "type": "credit",
                "status": "Completed",
            },
        )
    return jsonify({"accounts": state["accounts"], "primary_account_type": state["primary_account_type"]})


@app.route("/api/shared-lockers", methods=["POST"])
def create_shared_locker():
    payload = request.get_json(force=True)
    name = (payload.get("name") or "").strip()
    phones = payload.get("phones") or []

    if not name:
        return jsonify({"error": "Locker name is required"}), 400

    new_id = max((locker["id"] for locker in state["shared_lockers"]), default=0) + 1
    invites = []
    for phone in phones:
        clean_phone = str(phone).strip()
        if not clean_phone:
            continue
        token = uuid4().hex[:12]
        invites.append(
            {
                "phone": clean_phone,
                "token": token,
                "status": "pending",
                "invite_link": f"/invite/accept?token={token}",
            }
        )

    locker = {
        "id": new_id,
        "name": name,
        "members": [state["user"]["name"]],
        "contribution": 0,
        "invites": invites,
    }
    state["shared_lockers"].insert(0, locker)
    return jsonify(locker), 201


@app.route("/api/shared-lockers/accept", methods=["POST"])
def accept_shared_locker_invite():
    payload = request.get_json(force=True)
    token_input = (payload.get("token") or "").strip()
    member_name = (payload.get("member_name") or "").strip()
    token = token_input

    # Allow pasting full invite link as well as raw token.
    if "token=" in token_input:
        parsed = urlparse(token_input)
        token = parse_qs(parsed.query).get("token", [""])[0] or token_input.split("token=")[-1].split("&")[0]

    if not token or not member_name:
        return jsonify({"error": "Token and member name are required"}), 400

    for locker in state["shared_lockers"]:
        for invite in locker.get("invites", []):
            if invite["token"] == token:
                invite["status"] = "accepted"
                if member_name not in locker["members"]:
                    locker["members"].append(member_name)
                return jsonify(locker)

    return jsonify({"error": "Invite not found. Please use the exact token or full invite link shown in Shared Lockers."}), 400


@app.route("/api/shared-lockers/<int:locker_id>/contribute", methods=["POST"])
def contribute_shared_locker(locker_id):
    payload = request.get_json(force=True)
    member_name = (payload.get("member_name") or "").strip()
    amount = int(payload.get("amount") or 0)

    if amount <= 0:
        return jsonify({"error": "Contribution amount must be greater than zero"}), 400
    if not member_name:
        return jsonify({"error": "Member name is required"}), 400

    locker = next((item for item in state["shared_lockers"] if item["id"] == locker_id), None)
    if not locker:
        return jsonify({"error": "Shared locker not found"}), 404

    if member_name not in locker["members"]:
        return jsonify({"error": "Member is not part of this shared locker"}), 400

    locker["contribution"] += amount
    state["transactions"].insert(
        0,
        {
            "date": datetime.now().strftime("%Y-%m-%d"),
            "amount": amount,
            "type": "credit",
            "status": "Completed",
        },
    )
    return jsonify(locker)


if __name__ == "__main__":
    app.run(debug=True, port=5001)
