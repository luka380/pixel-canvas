import {NextFunction, Request, Response} from "express";
import {APIErrorCommon, ErrorCode, WSMessage} from "../types";

export function userSignDataValid(req: Request, res: Response, next: NextFunction) {
    const {username, password} = req.body;

    if (!!username && !!password) {
        if (username.length < 4 || username.length > 128 || password.length < 8 || password.length > 128) {
            res.status(400).json({
                failed: true,
                code: ErrorCode.INVALID_DATA
            } as APIErrorCommon);
            return;
        }
        next()
        return
    }

    res.status(400).json({
        failed: true,
        code: ErrorCode.INVALID_DATA
    } as APIErrorCommon);
}

function isValidHexColor(color: string) {
    const hexColorRegex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
    return hexColorRegex.test(color);
}

export function pixelPartialDtoValid(req: Request, res: Response, next: NextFunction) {
    const name = req.body.name;
    const picture_data = req.body.picture_data;

    if (!!name || !!picture_data) {

        if (!!name && name.length === 0) {
            res.status(400).json({
                failed: true,
                code: ErrorCode.INVALID_DATA
            } as APIErrorCommon);
            return;
        }

        if (!!picture_data) {
            if (!Array.isArray(picture_data) || !picture_data.every((row: any) => Array.isArray(row))) {
                res.status(400).json({
                    failed: true,
                    code: ErrorCode.INVALID_DATA
                } as APIErrorCommon);
                return;
            }

            const isSquareMatrix = picture_data.every(
                (row: any[]) => row.length === picture_data.length
            );

            const isValidMatrix = isSquareMatrix && picture_data.every(
                (row: any[]) =>
                    row.every((value: any) =>
                        typeof value === "string" && isValidHexColor(value)
                    )
            );

            if (!isValidMatrix) {
                res.status(400).json({
                    failed: true,
                    code: ErrorCode.BAD_PICTURE_DATA
                } as APIErrorCommon);
                return;
            }
        }

        next()
        return
    } else {
        res.status(400).json({
            failed: true,
            code: ErrorCode.INVALID_DATA
        } as APIErrorCommon);
        return
    }
}

export function pixelDtoValid(req: Request, res: Response, next: NextFunction) {
    const name = req.body.name;
    const picture_data = req.body.picture_data;

    if (!!name && !!picture_data) {
        if (name.length === 0) {
            res.status(400).json({
                failed: true,
                code: ErrorCode.INVALID_DATA
            } as APIErrorCommon);
            return;
        }

        if (!Array.isArray(picture_data) || !picture_data.every((row: any) => Array.isArray(row))) {
            res.status(400).json({
                failed: true,
                code: ErrorCode.INVALID_DATA
            } as APIErrorCommon);
            return;
        }

        const isSquareMatrix = picture_data.every(
            (row: any[]) => row.length === picture_data.length
        );

        const isValidMatrix = isSquareMatrix && picture_data.every(
            (row: any[]) =>
                row.every((value: any) =>
                    typeof value === "string" && isValidHexColor(value)
                )
        );

        if (!isValidMatrix) {
            res.status(400).json({
                failed: true,
                code: ErrorCode.BAD_PICTURE_DATA
            } as APIErrorCommon);
            return;
        }
        next()
        return
    } else {
        res.status(400).json({
            failed: true,
            code: ErrorCode.INVALID_DATA
        } as APIErrorCommon);
        return
    }
}

export function isValidMessage(message: WSMessage): WSMessage | undefined {
    if(!message.type || !message.data) {
        return undefined;
    }
    else if(message.type === "drawInfo"){
        if(!Number.isInteger(message.data.x) || !Number.isInteger(message.data.y) || !Number.isInteger(message.data.gridSize) || !message.data.color || !isValidHexColor(message.data.color)) {
            return undefined;
        }

        if(message.data.gridSize > 24) {
            return undefined;
        }

        return {
            type: "drawInfo",
            data: {
                x: message.data.x,
                y: message.data.y,
                color: message.data.color,
                gridSize: message.data.gridSize
            }
        } as WSMessage;
    }
    else if (message.type === "mousePosition"){
        if(!message.data.x || !message.data.y) {
            return undefined;
        }

        return {
            type: "mousePosition",
            data: {
                x: message.data.x,
                y: message.data.y
            }
        } as WSMessage;
    }
    else {
        return undefined
    }
}