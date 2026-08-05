import 'dotenv/config';
import { Pool, Client, QueryResult } from 'pg';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    // Add these for production:
    // max: 20,                  // max connections in pool
    // idleTimeoutMillis: 30000, // close idle connections after 30s
    // connectionTimeoutMillis: 2000, // error if can't connect in 2s
    // ssl: process.env.NODE_ENV === 'production'
    //     ? { rejectUnauthorized: false }
    //     : false
    ssl: { rejectUnauthorized: false } 
});

pool.on('error', (err) => {
    console.error('Unexpected error on idle client', err);
    process.exit(-1);
});

const query = (text: string, params?: any[]): Promise<QueryResult> => {
  return pool.query(text, params);
};

export default query;