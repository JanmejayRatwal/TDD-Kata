from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session


def test_register_user_with_valid_details(client: TestClient, db_session: Session) -> None:
    payload = {
        "name": "Alice Johnson",
        "email": "alice@example.com",
        "password": "StrongPassword123!",
    }

    try:
        response = client.post("/api/auth/register", json=payload)

        assert response.status_code == 201

        response_data = response.json()
        assert response_data["id"] is not None
        assert response_data["name"] == payload["name"]
        assert response_data["email"] == payload["email"]
        assert "password" not in response_data
        assert "hashed_password" not in response_data

        persisted_user = (
            db_session.execute(
                text(
                    "SELECT id, name, email, hashed_password "
                    "FROM users WHERE email = :email"
                ),
                {"email": payload["email"]},
            )
            .mappings()
            .one_or_none()
        )

        assert persisted_user is not None
        assert str(persisted_user["id"]) == str(response_data["id"])
        assert persisted_user["name"] == payload["name"]
        assert persisted_user["email"] == payload["email"]
        assert persisted_user["hashed_password"]
        assert persisted_user["hashed_password"] != payload["password"]
        assert payload["password"] not in persisted_user["hashed_password"]
    finally:
        db_session.rollback()

