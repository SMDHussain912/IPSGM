const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined,
  max: 5,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
  allowExitOnIdle: true,
});

const identifier = (value) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) throw new Error("Invalid SQL identifier.");
  return '"' + value + '"';
};

class Query {
  constructor(table) {
    this.table = identifier(table);
    this.action = "select";
    this.columns = "*";
    this.values = [];
    this.filters = [];
    this.sort = "";
    this.rowLimit = null;
  }
  select(columns = "*") {
    if (this.action === "select") {
      const cols = String(columns).split(",").map((v) => v.trim());
      if (cols.some((v) => v !== "*" && !/^[a-z_][a-z0-9_]*$/i.test(v))) throw new Error("Invalid selected column.");
      this.columns = cols.map((v) => v === "*" ? "*" : identifier(v)).join(", ");
    }
    return this;
  }
  eq(column, value) { this.filters.push({ column, op: "=", value }); return this; }
  neq(column, value) { this.filters.push({ column, op: "<>", value }); return this; }
  in(column, values) { this.filters.push({ column, op: "IN", value: values }); return this; }
  order(column, options = {}) {
    this.sort = " ORDER BY " + identifier(column) + (options.ascending === false ? " DESC" : " ASC");
    return this;
  }
  limit(value) { this.rowLimit = Math.max(0, Number(value) || 0); return this; }
  maybeSingle() { this.single = true; return this; }
  single() { this.single = true; return this; }
  insert(row) { this.action = "insert"; this.payload = row; return this; }
  update(row) { this.action = "update"; this.payload = row; return this; }
  delete() { this.action = "delete"; return this; }
  async execute() {
    try {
      const params = [];
      const bind = (value) => { params.push(value); return "$" + params.length; };
      const where = this.filters.map(({ column, op, value }) => {
        const col = identifier(column);
        if (op === "IN") {
          if (!Array.isArray(value) || value.length === 0) return "FALSE";
          return col + " = ANY(" + bind(value) + ")";
        }
        return col + " " + op + " " + bind(value);
      });
      const whereSql = where.length ? " WHERE " + where.join(" AND ") : "";
      let sql;
      if (this.action === "select") {
        sql = "SELECT " + this.columns + " FROM " + this.table + whereSql + this.sort;
        if (this.rowLimit !== null) sql += " LIMIT " + this.rowLimit;
      } else if (this.action === "insert") {
        const entries = Object.entries(this.payload || {});
        if (!entries.length) throw new Error("Insert payload cannot be empty.");
        const cols = entries.map(([key]) => identifier(key)).join(", ");
        const vals = entries.map(([, value]) => bind(value)).join(", ");
        sql = "INSERT INTO " + this.table + " (" + cols + ") VALUES (" + vals + ")";
      } else if (this.action === "update") {
        const entries = Object.entries(this.payload || {});
        if (!entries.length) throw new Error("Update payload cannot be empty.");
        const sets = entries.map(([key, value]) => identifier(key) + " = " + bind(value)).join(", ");
        sql = "UPDATE " + this.table + " SET " + sets + whereSql;
      } else {
        sql = "DELETE FROM " + this.table + whereSql;
      }
      const result = await pool.query(sql, params);
      if (this.action !== "select") return { data: null, error: null };
      let data = result.rows;
      if (this.single) {
        if (data.length > 1) throw new Error("Expected at most one row.");
        data = data[0] || null;
      }
      return { data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  }
  then(resolve, reject) { return this.execute().then(resolve, reject); }
}

module.exports = { from: (table) => new Query(table), query: (...args) => pool.query(...args) };
