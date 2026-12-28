const none = () => { throw new Error('이 기능은 브라우저판에 없어요'); };
export class Parser { constructor() { none(); } } export class Handler {} export class LocalStorage { constructor() { none(); } } export class SocksClient {} export const inspect = { custom: Symbol('inspect') }; export const getType = () => null; export const getExtension = () => null;
export default {};
