import {createGcWebV2} from "./handler.mjs";
Deno.serve(createGcWebV2({env:(name:string)=>Deno.env.get(name)}));
