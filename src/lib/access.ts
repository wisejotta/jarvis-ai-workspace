export const OPERATOR_ROLES = ['owner','administrator','operator','manager'];
export function canOperate(status: string, roles: readonly string[]) {return status === 'approved' && roles.some(role=>OPERATOR_ROLES.includes(role));}
export function canManage(status: string, roles: readonly string[]) {return status === 'approved' && roles.some(role=>role==='owner'||role==='administrator');}
export function canEnter(status: string) {return status === 'approved';}
