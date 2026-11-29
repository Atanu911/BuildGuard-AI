from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from app.config import settings

connect_args = {}
db_url = settings.resolved_database_url
if "sqlite" in db_url:
    connect_args = {"check_same_thread": False}

engine = create_engine(db_url, connect_args=connect_args, echo=False)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _run_safe_column_migrations():
    """Add new backward-compatible columns to existing tables without altering existing data."""
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    column_additions = {
        "point_cloud_scans": [
            ("source_type", "VARCHAR(50) DEFAULT 'lidar'"),
            ("inspection_date", "DATETIME"),
            ("floor_label", "VARCHAR(50)"),
        ],
        "deviations": [
            ("floor_number", "INTEGER DEFAULT 1"),
        ],
    }

    with engine.begin() as conn:
        for table_name, cols in column_additions.items():
            if table_name not in existing_tables:
                continue
            existing_cols = {c["name"] for c in inspector.get_columns(table_name)}
            for col_name, col_type in cols:
                if col_name not in existing_cols:
                    conn.execute(
                        text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type}")
                    )


def init_db():
    # Ensure all model classes are registered on Base before create_all
    from app.models import models  # noqa: F401
    from app.models import urban_models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _run_safe_column_migrations()
