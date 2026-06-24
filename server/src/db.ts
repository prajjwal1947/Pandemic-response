import { Pool, PoolClient } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
});

export const getDbClient = async (): Promise<PoolClient> => {
    return pool.connect();
};

export const query = (text: string, params?: unknown[]) => {
    return pool.query(text, params);
};

export const closeDbPool = async () => {
    await pool.end();
};
