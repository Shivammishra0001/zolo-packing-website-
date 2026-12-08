import { type CanActivate, type ExecutionContext, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../common/errors.js';
import type { Role } from '../generated/prisma/client.js';
import type { AuthUser } from './auth.types.js';

/**
 * What each role may do. This table is the single source of truth: the API enforces it on every
 * admin route, and /auth/me sends the signed-in user's list so the portals can hide what they can't use.
 */
export const PERMISSIONS = [
  'dashboard.view',
  'orders.view',
  'orders.manage',
  'catalogue.manage',
  'customers.view',
  'rfqs.view',
  'rfqs.quote',
  'staff.manage',
  'audit.view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  CUSTOMER: [],
  ADMIN: PERMISSIONS,
  CATALOG_MANAGER: ['dashboard.view', 'catalogue.manage'],
  ORDER_MANAGER: ['dashboard.view', 'orders.view', 'orders.manage', 'customers.view', 'rfqs.view', 'rfqs.quote'],
  SUPPORT: ['dashboard.view', 'orders.view', 'customers.view', 'rfqs.view'],
};

export const STAFF_ROLES = ['ADMIN', 'CATALOG_MANAGER', 'ORDER_MANAGER', 'SUPPORT'] as const satisfies readonly Role[];
export type StaffRole = (typeof STAFF_ROLES)[number];

export const permissionsFor = (role: Role): Permission[] => [...ROLE_PERMISSIONS[role]];
export const isStaff = (role: Role) => role !== 'CUSTOMER';
export const can = (role: Role, permission: Permission) => ROLE_PERMISSIONS[role].includes(permission);

const PERMISSION_KEY = 'zolo:permission';

/** Route needs one of these permissions. Use on admin controllers or handlers, together with PermissionsGuard. */
export const RequirePermission = (...anyOf: [Permission, ...Permission[]]) => SetMetadata(PERMISSION_KEY, anyOf);

/** Runs after the global authentication guard, so `request.user` is the freshly loaded user and role. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const needed = this.reflector.getAllAndOverride<Permission[] | undefined>(PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!needed) {
      // An admin route without a declared permission is a bug: refuse rather than allow.
      throw new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'This action is not allowed for your role');
    }
    const user = context.switchToHttp().getRequest<{ user?: AuthUser | null }>().user;
    if (!user || !needed.some((p) => can(user.role, p))) {
      throw new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'This action is not allowed for your role');
    }
    return true;
  }
}
