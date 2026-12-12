import {createApi} from './core.mjs';
import {createSurface} from './surface.mjs';
import {assets} from '../dist/assets.mjs';
export default {fetch:createSurface(createApi(), assets)};
