import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {User} from "./entities/User";
import {Picture} from "./entities/Picture";

export const AppDataSource = new DataSource({
    type: 'postgres',
    host: 'localhost',
    port: 5432,
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: 'script_languages',
    synchronize: true,
    logging: false,
    entities: [User, Picture],
});
