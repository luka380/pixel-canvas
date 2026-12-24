export enum ErrorCode {
    DUPLICATE_USERNAME = "DUPLICATE_USERNAME",
    BAD_PICTURE_DATA = "BAD_PICTURE_DATA",
    LOGGED_IN = "LOGGED_IN",
    INCORRECT_CREDENTIALS = "INCORRECT_CREDENTIALS",
    INVALID_DATA = "INVALID_DATA",
    NO_SUCH_ENTITY = "NO_SUCH_ENTITY",
    NOT_YOURS = "NOT_YOURS",
    NOT_AUTHENTICATED = "NOT_AUTHENTICATED",
    INTERNAL_ERROR = "INTERNAL_ERROR"
}

export type APIErrorCommon = {
    failed: boolean,
    code: ErrorCode,
    extra: any
}

export type LoginRes = {
    failed: false;
    token: string;
    user_id: string;
    username: string;
}

export type RegistrationRes = {
    failed: false;
    user_id: string;
}

export type BasePictureDto = {
    name: string;
    picture_data: string[][];
}

export type PictureDto = BasePictureDto & {
    picture_id: string;
    author: {
        user_id: string;
        username: string;
    };
    created_at: string;
    updated_at: string;
}

export type Payload = {
    id: string,
    iat: string
}

export type UserDto = {
    id: string;
    username: string;
    password: string;
}

export interface CustomWebSocket extends WebSocket {
    user: UserDto;
    picture_id: string;
}

export type Position = {
    x: number;
    y: number;
}

export type WSMessage =
    | {
    type: "mousePosition";
    data: Position;
}
    | {
    type: "drawInfo";
    data: DrawInfo
};

export type MouseResponse = {
    x: number;
    y: number;
    username: string
}

export type DrawInfo = {
    x: number;
    y: number;
    color: string;
    gridSize: number;
}

export type PictureInfo = {
    data: string[][],
    size: number
}

export type WSResponse = {
    mouseMovements: MouseResponse[];
    drawType: "PictureInfo" | "DrawInfo";
    drawInfo: DrawInfo[] | PictureInfo;
    active: string[]
};
