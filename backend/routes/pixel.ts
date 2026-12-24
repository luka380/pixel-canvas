import {Request, Response, Router} from 'express';
import {pixelRepository} from "../repositories/pixelRepository";
import {authenticated} from "../filters/authFilters";
import {APIErrorCommon, ErrorCode} from "../types";
import {userRepository} from "../repositories/userRepository";
import {pixelDtoValid, pixelPartialDtoValid} from "../filters/dataFilters";

const pixelRouther = Router();
const pixelRepo = pixelRepository;
const userRepo = userRepository;

pixelRouther.get('/', async (req: Request, res: Response) => {
    const author = req.query.author;
    const page = Number(req.query.page) || 1;
    let limit = Number(req.query.limit) || 10;
    const older_first = Boolean(req.query.older_first) || false;

    if (limit > 25 || limit < 1) {
        limit = 10
    }

    const lowerLimit = (page - 1) * limit;
    const upperLimit = page * limit;

    if (!!author) {
        let pictures = await pixelRepo.getByAuthorId(author.toString(), lowerLimit, upperLimit)

        if (older_first)
            pictures.pictures = pictures.pictures.reverse()

        res.status(200).json(pictures)
        return
    }

    const pictures = await pixelRepo.getAll(lowerLimit, upperLimit)
    if (older_first)
        pictures.pictures = pictures.pictures.reverse()

    res.status(200).json(pictures)
})

pixelRouther.get('/:pictureId', async (req: Request, res: Response) => {
    const pictureId = req.params.pictureId;
    const picture = await pixelRepo.getById(pictureId);

    if (!picture) {
        res.status(404).json({
            failed: true,
            code: ErrorCode.NO_SUCH_ENTITY
        } as APIErrorCommon)
        return
    }

    res.status(200).json({failed: false, picture: picture})
})

pixelRouther.post('/', authenticated, pixelDtoValid, async (req: Request, res: Response) => {
    const name: string = req.body.name;
    const picture_data: string[][] = req.body.picture_data;
    const userData = req.body.userData;

    const user = await userRepo.getById(userData.id);

    if (!user) {
        res.status(404).json({
            failed: true,
            code: ErrorCode.NO_SUCH_ENTITY
        } as APIErrorCommon)
        return
    }

    const newId = await pixelRepo.add(user.username, user.id, name, picture_data)

    res.status(200).json({failed: false, picture_id: newId})
})

pixelRouther.patch('/:pictureId', authenticated, pixelPartialDtoValid, async (req: Request, res: Response) => {
    const name: string = req.body.name;
    const picture_data: string[][] = req.body.picture_data;
    const pictureId: string = req.params.pictureId;
    const userData = req.body.userData;

    const user = await userRepo.getById(userData.id);
    const picture = await pixelRepo.getById(pictureId);

    if (!picture || !user) {
        res.status(404).json({
            failed: true,
            code: ErrorCode.NO_SUCH_ENTITY
        } as APIErrorCommon)
        return
    }

    if (picture.author.user_id !== user.id) {
        res.status(403).json({
            failed: true,
            code: ErrorCode.NOT_YOURS
        } as APIErrorCommon)
        return
    }

    if (!!name) {
        picture.name = name
    }
    if (!!picture_data) {
        picture.picture_data = picture_data
    }

    await pixelRepo.update(picture.picture_id, picture)

    res.status(200).json({failed: false})
})

pixelRouther.delete('/:pictureId', authenticated, async (req: Request, res: Response) => {
    const pictureId = req.params.pictureId;
    const picture = await pixelRepo.getById(pictureId);
    const userData = req.body.userData;
    const user = await userRepo.getById(userData.id);

    if (!picture || !user) {
        res.status(404).json({
            failed: true,
            code: ErrorCode.NO_SUCH_ENTITY
        } as APIErrorCommon)
        return
    }

    if (picture.author.user_id !== user.id) {
        res.status(403).json({
            failed: true,
            code: ErrorCode.NOT_YOURS
        } as APIErrorCommon)
        return
    }

    await pixelRepo.remove(pictureId)

    res.status(200).json({
        failed: false
    })
})
export default pixelRouther;
