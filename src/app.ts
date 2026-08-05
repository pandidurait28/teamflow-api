import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors'
import cookieParser from 'cookie-parser'

const app = express();

const corsOptions = {
    origin: ['http://localhost:5173'],
    credentials: true
};
app.use(cors(corsOptions));

// Middleware to parse JSON bodies
app.use(express.json());
// Middleware to parse URL-encoded bodies
app.use(express.urlencoded({ extended: true }));

// Middleware to populates req.cookies
app.use(cookieParser());

app.get('/health', (req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', message: 'Server is healthy' });
});

// Global 404 handler
app.use((req: Request, res: Response, next: NextFunction) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

// Global Error handler
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    console.error(err.stack);
    res.status(500).json({ error: 'Internal Server Error' });
});

export default app;