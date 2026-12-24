import 'reflect-metadata';
import express from 'express';
import cors from 'cors';
import authRouter from './routes/auth';
import pixelRouter from './routes/pixel';
import * as http from "node:http";
import { WebSocketServer } from 'ws';
import {wsServer, wsServerInit} from "./wsServer";
import {AppDataSource} from "./data-source";
import path from "node:path";

export const SIGN_SECRET = process.env.SIGN_SECRET!;

const app = express();
const PORT = 3000;

const httpServer = http.createServer(app);

const ws = new WebSocketServer({noServer: true})

app.use(express.json());

app.use(cors({
    origin: 'http://localhost:5173',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use('/auth', authRouter);
app.use('/pictures', pixelRouter);

app.use(express.static(path.join(__dirname, 'dist')));

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

AppDataSource.initialize()

wsServer(httpServer, ws)
wsServerInit(ws)

httpServer.listen(PORT, () => {
    console.log(`Server running on https://localhost: ${PORT} `);
});