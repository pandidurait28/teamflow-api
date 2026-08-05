import 'dotenv/config';
import app from './app';
import query from './config/db.config'

const PORT = process.env.PORT || 3000;

const startServer = async () => {
    try {
        // Verify database connection before starting the server
        const res = await query('SELECT NOW()');
        console.log(`Database connected successfully at ${res.rows[0].now}`);

        app.listen(PORT, () => {
            console.log(`Server is running on http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error('Failed to connect to the database or start server:', error);
        process.exit(1);
    }
};

startServer();