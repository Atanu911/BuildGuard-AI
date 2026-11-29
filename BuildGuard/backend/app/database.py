from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from sqlalchemy.pool import NullPool

from app.config import settings

connect_args = {}
db_url = settings.resolved_database_url
engine_kwargs: dict = {"echo": False}

if "sqlite" in db_url:
    connect_args = {"check_same_thread": False, "timeout": 30}
elif settings.uses_pgbouncer_transaction_pool:
    # Transaction-mode PgBouncer (:6543) requires disabling SQLAlchemy client pooling
    engine_kwargs["poolclass"] = NullPool
else:
    engine_kwargs["pool_pre_ping"] = True

engine = create_engine(db_url, connect_args=connect_args, **engine_kwargs)

if "sqlite" in db_url:
    @event.listens_for(engine, "connect")
    def _configure_sqlite_wal(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA synchronous=NORMAL;")
        cursor.execute("PRAGMA busy_timeout=30000;")
        cursor.close()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _run_safe_column_migrations(target_engine):
    """Add new backward-compatible columns to existing tables without altering existing data."""
    inspector = inspect(target_engine)
    existing_tables = set(inspector.get_table_names())
    is_pg = target_engine.dialect.name == "postgresql"
    dt_type = "TIMESTAMP" if is_pg else "DATETIME"

    column_additions = {
        "projects": [
            ("card_image_url", "VARCHAR(512)"),
            ("architecture_meta_json", "TEXT"),
        ],
        "point_cloud_scans": [
            ("source_type", "VARCHAR(50) DEFAULT 'lidar'"),
            ("inspection_date", dt_type),
            ("floor_label", "VARCHAR(50)"),
        ],
        "deviations": [
            ("floor_number", "INTEGER DEFAULT 1"),
        ],
        "bim_models": [
            ("checksum_sha256", "VARCHAR(64)"),
            ("processing_duration_sec", "FLOAT"),
            ("schema_version", "VARCHAR(50)"),
            ("coordinate_system", "TEXT"),
            ("bounds_json", "TEXT"),
            ("statistics_json", "TEXT"),
            ("warnings_json", "TEXT"),
            ("error_message", "TEXT"),
            ("geometry_glb_path", "VARCHAR(500)"),
            ("version_number", "INTEGER DEFAULT 1"),
            ("source_provider", "VARCHAR(50) DEFAULT 'upload'"),
            ("uploaded_by_id", "INTEGER"),
        ],
    }

    with target_engine.begin() as conn:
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

    direct_url = settings.resolved_direct_url
    ddl_engine = (
        create_engine(direct_url, poolclass=NullPool, echo=False)
        if direct_url != db_url and not "sqlite" in direct_url
        else engine
    )
    try:
        Base.metadata.create_all(bind=ddl_engine)
        _run_safe_column_migrations(ddl_engine)
    finally:
        if ddl_engine is not engine:
            ddl_engine.dispose()
