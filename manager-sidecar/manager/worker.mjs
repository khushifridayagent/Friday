import {createRuntime} from './runtime.mjs';
import {createSurface} from './surface.mjs';
import {assets} from '../dist/assets.mjs';
const runtime=createRuntime();
export default {fetch:createSurface(runtime.handler,assets),scheduled:(controller,env)=>runtime.scheduled(controller,env)};
