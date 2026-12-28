import {handler} from './handler.mjs';
Deno.serve(handler({env:(key:string)=>Deno.env.get(key)}));
