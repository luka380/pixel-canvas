import {NextFunction, Request, Response} from "express";
import {APIErrorCommon, ErrorCode, Payload, UserDto} from "../types";
import {verify} from "jsonwebtoken";
import {SIGN_SECRET} from "../app";
import {userRepository} from "../repositories/userRepository";

export function isAlreadyAuthenticated(req: Request, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;

    if (!!authHeader) {
        res.status(400).json({
            failed: true,
            code: ErrorCode.LOGGED_IN
        } as APIErrorCommon);
        return
    }
    next()
}

export function authenticated(req: Request, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    const userRepo = userRepository;

    if (!!authHeader) {
        const token = authHeader.split(' ')[1];

        verify(token, SIGN_SECRET, (err: any, payload: any) => {
            if (err) {
                res.status(401).json({
                    failed: true,
                    code: ErrorCode.NOT_AUTHENTICATED
                } as APIErrorCommon);
                return
            }

            const data = payload as Payload;
            if (!!userRepo.getById(data.id)) {
                req.body.userData = data
                next();
                return;
            } else {
                res.status(401).json({
                    failed: true,
                    code: ErrorCode.NOT_AUTHENTICATED
                } as APIErrorCommon);
                return;
            }
        });
    } else {
        res.status(401).json({
            failed: true,
            code: ErrorCode.NOT_AUTHENTICATED
        } as APIErrorCommon);
        return
    }
}

export async function authenticatedMethod(authHeader: string | undefined): Promise<UserDto | undefined> {
    const userRepo = userRepository;

    if (!authHeader) {
        return undefined
    }

    const token = authHeader.split(' ')[1];
    const jwt = verify(token, SIGN_SECRET)
    const data = jwt as unknown as Payload;// check if payload can be cast
    const user = await userRepo.getById(data.id)

    if (!!user) {
        return user;
    }

    return undefined
}