"""Run the MAS audit summary against synthetic events on an isolated PostgreSQL 17."""
import importlib.util
from pathlib import Path
import subprocess
import time
import unittest


spec = importlib.util.spec_from_file_location("watch", Path(__file__).resolve().parents[2] / "deploy/mas-watch.py")
watch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(watch)
drill_spec = importlib.util.spec_from_file_location("drill", Path(__file__).resolve().parents[2] / "deploy/restore-drill.py")
drill = importlib.util.module_from_spec(drill_spec)
drill_spec.loader.exec_module(drill)


class SecurityWindow(unittest.TestCase):
    def setUp(self):
        cid = subprocess.check_output(["docker", "run", "-d", "--rm", "--network", "none",
                                       "-e", "POSTGRES_PASSWORD=fixture-only", "postgres:17-alpine"], text=True).strip()
        self.addCleanup(subprocess.run, ["docker", "stop", cid], check=True, stdout=subprocess.DEVNULL)
        for _ in range(60):
            if subprocess.run(["docker", "exec", cid, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"],
                              capture_output=True).returncode == 0:
                break
            time.sleep(.25)
        else:
            self.fail("isolated PostgreSQL did not start")
        self.cid = cid

    def query(self, sql):
        return subprocess.check_output(["docker", "exec", "-i", self.cid, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1",
                                        "-U", "postgres"], text=True, input=sql).strip()

    def test_audit_grants_on_restored_tables(self):
        self.query("""
            CREATE ROLE hardware_store_app;
            CREATE TABLE security_audit_events(id int);
            GRANT SELECT, INSERT ON security_audit_events TO hardware_store_app;
        """)
        with self.assertRaises(ValueError):
            drill.check_audit_grants(self.query)
        self.query("CREATE TABLE audit_entries(id int); GRANT SELECT, INSERT ON audit_entries TO hardware_store_app;")
        drill.check_audit_grants(self.query)
        for table in ("audit_entries", "security_audit_events"):
            for grant in ("UPDATE (id)", "DELETE", "TRUNCATE"):
                with self.subTest(table=table, grant=grant):
                    self.query(f"GRANT {grant} ON {table} TO hardware_store_app;")
                    with self.assertRaises(ValueError):
                        drill.check_audit_grants(self.query)
                    self.query(f"REVOKE {grant} ON {table} FROM hardware_store_app;")
                    drill.check_audit_grants(self.query)

    def test_summary(self):
        seed = """
        CREATE TABLE security_audit_events(event_type text, outcome text,
                    subject_user_account_id int, occurred_at_utc timestamptz);
        INSERT INTO security_audit_events
          SELECT 'Identity.Login.Failed','Rejected',1,now() FROM generate_series(1,5);
        INSERT INTO security_audit_events
          SELECT 'Identity.Login.Failed','Rejected',NULL,now() FROM generate_series(1,5);
        INSERT INTO security_audit_events VALUES
          ('Identity.Login.Succeeded','Succeeded',1,now()),
          ('Identity.RolePermissionsChanged','Succeeded',2,now()),
          ('Identity.UserRolesChanged','Succeeded',2,now()),
          ('Identity.StepUp.Failed','Rejected',2,now()),
          ('System.DataReset','Failed',3,now()),
          ('System.BackupDownloaded','Succeeded',3,now()),
          ('System.BackupDeleted','Succeeded',3,now()-interval '6 minutes');
        """
        self.assertEqual(self.query(seed + watch.SECURITY_QUERY), "1|10|1|1|2|0|0|1|0")
        self.assertEqual(self.query("SELECT count(*) FROM security_audit_events;"), "17")


if __name__ == "__main__":
    unittest.main()
