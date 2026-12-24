import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import {PictureDto} from "../types";
import {Picture} from "./Picture";

@Entity()
export class User {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ unique: true })
    username!: string;

    @Column()
    password!: string;

    @OneToMany(() => Picture, (picture) => picture.author)
    pictures!: Picture[];
}
