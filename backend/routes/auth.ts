import {Request, Response, Router} from 'express';
import {isAlreadyAuthenticated} from "../filters/authFilters";
import {userSignDataValid} from "../filters/dataFilters";
import {userRepository} from "../repositories/userRepository";
import {APIErrorCommon, ErrorCode, LoginRes, RegistrationRes} from "../types";
import {sign} from "jsonwebtoken";
import {SIGN_SECRET} from "../app";
import {v4 as uuidv4} from 'uuid';

const authRouter = Router();
const userRepo = userRepository;

authRouter.post('/login', isAlreadyAuthenticated, userSignDataValid, async (req: Request, res: Response) => {
    const {username, password} = req.body;

    const user = await userRepo.getByUserName(username)

    if (!user) {
        res.status(404).json({
            failed: true,
            code: ErrorCode.NO_SUCH_ENTITY
        } as APIErrorCommon);
        return
    }

    if (user?.password !== password) {
        res.status(404).json({
            failed: true,
            code: ErrorCode.INCORRECT_CREDENTIALS
        } as APIErrorCommon);
        return;
    }

    const token = sign({id: user?.id, iat: Math.floor(Date.now() / 1000)}, SIGN_SECRET)

    res.status(200).json({
        failed: false,
        token: token,
        user_id: user?.id,
        username: user?.username
    } as LoginRes)
})

authRouter.post('/register', isAlreadyAuthenticated, userSignDataValid, async (req: Request, res: Response) => {
    const {username, password} = req.body;

    const user = await userRepo.getByUserName(username)

    if (!!user) {
        res.status(404).json({
            failed: true,
            code: ErrorCode.DUPLICATE_USERNAME
        } as APIErrorCommon);
        return
    }

    const newUser = {
        username: username,
        password: password,
        id: uuidv4()
    }

    await userRepo.add(newUser)

    res.status(200).json({
        failed: false,
        user_id: newUser.id,
    } as RegistrationRes)
});

export default authRouter;
