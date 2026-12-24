import {PictureDto} from "../types";
import {Picture} from "../entities/Picture";
import {AppDataSource} from "../data-source";
import {User} from "../entities/User";

class PixelRepository {
    async getAll(lower: number, upper: number): Promise<{ pictures: PictureDto[], total: number }> {
        const pictures = await AppDataSource.getRepository(Picture).findAndCount({
            skip: lower,
            take: upper,
            relations: ['author'],
        });
        
        const pictureDtos: PictureDto[] = pictures[0].map((picture) => ({
            picture_id: picture.picture_id,
            author: {
                username: picture.author.username,
                user_id: picture.author.id
            },
            name: picture.name,
            picture_data: picture.picture_data,
            created_at: picture.created_at.toISOString(),
            updated_at: picture.updated_at.toISOString(),
        }));

        return {pictures: pictureDtos, total: pictures[1]};
    }

    async getByAuthorId(id: string, lower: number, upper: number): Promise<{ pictures: PictureDto[], total: number }> {
        const repository = AppDataSource.getRepository(Picture);
        const [pictures, total] = await repository.findAndCount({
            where: {author: {id: id}},
            skip: lower,
            take: upper - lower,
            relations: ['author']
        });
        const pictureDtos: PictureDto[] = pictures.map((picture) => ({
            picture_id: picture.picture_id,
            author: {
                username: picture.author.username,
                user_id: picture.author.id
            },
            name: picture.name,
            picture_data: picture.picture_data,
            created_at: picture.created_at.toISOString(),
            updated_at: picture.updated_at.toISOString(),
        }));
        return {pictures: pictureDtos, total: total};
    }

    async getById(id: string): Promise<PictureDto | undefined> {
        const picture = await AppDataSource.getRepository(Picture).findOne({
            where: {picture_id: id},
            relations: ['author']
        });

        if (picture) {
            return {
                picture_id: picture.picture_id,
                author: {
                    username: picture.author.username,
                    user_id: picture.author.id
                },
                name: picture.name,
                picture_data: picture.picture_data,
                created_at: picture.created_at.toISOString(),
                updated_at: picture.updated_at.toISOString(),
            } as PictureDto;
        }

        return undefined;
    }

    async add(username: string, user_id: string, name: string, picture_data: string[][]) {
        const userRepository = AppDataSource.getRepository(User);
        const pictureRepository = AppDataSource.getRepository(Picture);

        const user = await userRepository.findOne({where: {id: user_id, username: username}});

        if (!user) {
            throw new Error('User not found');
        }

        const picture = pictureRepository.create({
            author: user,
            name: name,
            picture_data: picture_data,
            created_at: Date.now().toString(),
            updated_at: Date.now().toString()
        });

        await pictureRepository.save(picture);
        return picture.picture_id;
    }

    async update(id: string, updatedPixels: PictureDto): Promise<boolean> {
        const repository = AppDataSource.getRepository(Picture);
        const picture = await repository.findOne({where: {picture_id: id}, relations: ['author']});
        if (!picture) return false;

        await repository.update(id, {
            name: updatedPixels.name,
            picture_data: updatedPixels.picture_data,
            author: picture.author,
            updated_at: new Date(),
        });
        return true;
    }

    async remove(id: string): Promise<boolean> {
        const repository = AppDataSource.getRepository(Picture);
        const result = await repository.delete({picture_id: id});
        return result.affected !== 0;
    }
}

export const pixelRepository = new PixelRepository();
