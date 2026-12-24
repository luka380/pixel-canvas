import * as http from "node:http";
import {authenticatedMethod} from "./filters/authFilters";
import {pixelRepository} from "./repositories/pixelRepository";
import {CustomWebSocket, DrawInfo, ErrorCode, MouseResponse, Position, WSResponse} from "./types";
import {WebSocketServer} from "ws";
import {isValidMessage} from "./filters/dataFilters";

type Group = {
    clients: CustomWebSocket[]
    mouseBuffer: Map<string, Position>
    pixelBuffer: Map<number, Map<number, string>>
    image: string[][]
    gridSize: number
    update: boolean
}

const imageMap = new Map<string, Group>();
let message_interval_id
let picture_interval_id

export function emptyBuffer() {
    for (const group of imageMap.values()) {

        if (!group.update)
            continue;

        const users: string[] = group.clients.map((value) => {
            return value.user.username
        })
        const mm: MouseResponse[] = []
        const drawL: DrawInfo[] = []

        for (const entry of group.mouseBuffer.entries()) {
            mm.push({
                x: entry[1].x,
                y: entry[1].y,
                username: entry[0]
            })
        }
        group.mouseBuffer.clear()

        for (const entry of group.pixelBuffer.entries()) {
            for (const internal of entry[1].entries()) {
                drawL.push({
                    x: entry[0],
                    y: internal[0],
                    color: internal[1],
                    gridSize: group.gridSize
                })
            }
        }
        group.pixelBuffer.clear()

        const response: WSResponse = {
            mouseMovements: mm,
            drawType: "DrawInfo",
            drawInfo: drawL,
            active: users
        }

        const stringJson = JSON.stringify(response)

        for (const client of group.clients) {
            client.send(stringJson)
        }

        group.update = false
    }
}

export function sendPicture() {
    for (const group of imageMap.values()) {

        let org_matrix = group.image
        let new_matrix = Array.from({ length: group.gridSize }, () => Array<string>(group.gridSize).fill('#FFFFFF'))

        for (let i = 0; i < org_matrix.length && i < group.gridSize; i++) {
            for (let j = 0; j < org_matrix[i].length && j < group.gridSize; j++) {
                new_matrix[i][j] = org_matrix[i][j]
            }
        }

        const response: WSResponse = {
            mouseMovements: [],
            drawType: "PictureInfo",
            drawInfo: {
                data: new_matrix,
                size: group.image.length,
            },
            active: group.clients.map((value) => {
                return value.user.username
            })
        }

        const stringJson = JSON.stringify(response)
        for (const client of group.clients) {
            client.send(stringJson)
        }
    }
}

export function wsServer(httpServer: http.Server<typeof http.IncomingMessage, typeof http.ServerResponse>, ws: WebSocketServer) {

    message_interval_id = setInterval(emptyBuffer, 40);
    picture_interval_id = setInterval(sendPicture, 500);

    httpServer.on("upgrade", async (req, socket, head) => {
        const path = req.url;
        const url = new URL("ws://localhost:3000" + path!);

        const authentication = url.searchParams.get("authorization");
        const picture_id = url.searchParams.get("picture_id");

        if (!authentication || !picture_id) return socket.destroy()

        const user = await authenticatedMethod("Bearer: " + authentication);
        const picture = await pixelRepository.getById(picture_id);

        if (!user || !picture) {
            return socket.destroy()
        }

        if (url.pathname === "/ws/picture") {
            ws.handleUpgrade(req, socket, head, (wsObj) => {
                const custom: CustomWebSocket = wsObj as unknown as CustomWebSocket;
                custom.user = user;
                custom.picture_id = picture.picture_id;
                ws.emit("connection", custom, req);
            });
        } else {
            socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
            socket.destroy();
        }
    });
}

export function wsServerInit(ws: WebSocketServer) {
    ws.on("connection", async (wsClient, req) => {
        const cws = wsClient as unknown as CustomWebSocket;

        const user = cws.user
        const picture = cws.picture_id;
        const grp = imageMap.get(picture)

        if (!!grp) {
            grp.clients.push(cws)
            grp.update = true;
        } else {
            const group: Group = {
                clients: [],
                mouseBuffer: new Map<string, Position>(),
                pixelBuffer: new Map<number, Map<number, string>>(),
                image: (await pixelRepository.getById(picture))?.picture_data!,
                gridSize: (await pixelRepository.getById(picture))?.picture_data.length!,
                update: true,
            }

            group.clients.push(cws)
            imageMap.set(picture, group);
        }

        wsClient.send(JSON.stringify({
                message: `Connected`,
                user: user.username
            })
        )

        wsClient.on("message", (message) => {
            const validMessage = isValidMessage(JSON.parse(message.toString()));

            if (!validMessage) {
                wsClient.send(JSON.stringify({
                    failed: true,
                    code: ErrorCode.INVALID_DATA
                }));
                return
            }

            const group: Group = imageMap.get(picture)!;

            if (validMessage.type === "mousePosition") {
                group.mouseBuffer.set(user.username, validMessage.data)
                group.update = true;
            } else {
                if (validMessage.data.x >= group.image.length || validMessage.data.y >= group.image.length || validMessage.data.x < 0 || validMessage.data.y < 0) {
                    wsClient.send(JSON.stringify({
                        failed: true,
                        code: ErrorCode.INVALID_DATA
                    }))
                    return
                }

                const ymap = group.pixelBuffer.get(validMessage.data.x)
                if (!ymap) {
                    group.pixelBuffer.set(validMessage.data.x, new Map<number, string>())
                }
                if (validMessage.data.gridSize > group.image.length) {
                    const diff = validMessage.data.gridSize - group.image.length
                    const org_size = group.image.length

                    for (let i = 0; i < diff; i++) {
                        const column: string[] = Array(org_size).fill('#FFFFFF')
                        group.image.push(column)
                    }

                    for (const valueElement of group.image) {
                        for (let i = 0; i < diff; i++) {
                            valueElement.push('#FFFFFF')
                        }
                    }
                }
                group.gridSize = validMessage.data.gridSize;
                group.pixelBuffer.get(validMessage.data.x)?.set(validMessage.data.y, validMessage.data.color)
                group.image[validMessage.data.x][validMessage.data.y] = validMessage.data.color
                group.update = true;
            }

        });

        wsClient.on("close", () => {
            const connections = imageMap.get(cws.picture_id)!;
            if (connections) {
                const index = connections.clients.indexOf(cws);
                if (index > -1) {
                    connections.clients.splice(index, 1);
                    if (connections.clients.length === 0) {
                        imageMap.delete(cws.picture_id);
                        connections.update = true
                    }
                }
            }
        });
    })
}