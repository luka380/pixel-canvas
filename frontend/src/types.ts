import { ref } from 'vue'

export interface AuthInfo {
  token: string;
  username: string;
  user_id: string;
}

export enum ResponseCode {
  DUPLICATE_USERNAME = "DUPLICATE_USERNAME",
  BAD_PICTURE_DATA = "BAD_PICTURE_DATA",
  LOGGED_IN = "LOGGED_IN",
  INCORRECT_CREDENTIALS = "INCORRECT_CREDENTIALS",
  INVALID_DATA = "INVALID_DATA",
  NO_SUCH_ENTITY = "NO_SUCH_ENTITY",
  NOT_YOURS = "NOT_YOURS",
  NOT_AUTHENTICATED = "NOT_AUTHENTICATED",
  INTERNAL_ERROR = "INTERNAL_ERROR",
  GOOD = "GOOD",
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
};

export type PictureResponse = {
  picture: PictureDto[];
  total: number;
}

export function castToResponseCode(value: string): ResponseCode{
  if (Object.values(ResponseCode).includes(value as ResponseCode)) {
    return value as ResponseCode;
  }
  return ResponseCode.INTERNAL_ERROR;
}

export type APIErrorCommon = {
  failed: true;
  code: ResponseCode;
  extra?: any;
};

export enum ToolType {
  "Eraser",
  "Pen",
  "Bucket"
}

export type cursor = {
  x: number,
  y: number,
}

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
