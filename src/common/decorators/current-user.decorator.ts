import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { SafeUser } from '../types';

export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): SafeUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
