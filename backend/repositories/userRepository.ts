import {AppDataSource} from "../data-source";
import {User} from "../entities/User";
import {UserDto} from "../types";

class UserRepository {
    private repo = AppDataSource.getRepository(User);

    async getAll(): Promise<UserDto[]> {
        const users = await this.repo.find();
        return users.map(user => ({
            id: user.id,
            username: user.username,
            password: user.password
        }));
    }

    async getById(id: string): Promise<UserDto | undefined> {
        const user = await this.repo.findOneBy({id});
        return user ? {
            id: user.id,
            username: user.username,
            password: user.password
        } : undefined;
    }

    async getByUserName(username: string): Promise<UserDto | undefined> {
        const user = await this.repo.findOneBy({username});
        return user ? {
            id: user.id,
            username: user.username,
            password: user.password
        } : undefined;
    }

    async add(userDto: UserDto): Promise<void> {
        const user = this.repo.create(userDto);
        await this.repo.save(user);
    }

    async update(id: string, updatedUserDto: UserDto): Promise<boolean> {
        const result = await this.repo.update(id, updatedUserDto);
        return result.affected !== 0;
    }

    async remove(id: string): Promise<boolean> {
        const result = await this.repo.delete(id);
        return result.affected !== 0;
    }
}

export const userRepository = new UserRepository();
