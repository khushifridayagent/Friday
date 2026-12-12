import test from 'node:test';
import assert from 'node:assert/strict';
import {parseChatGPTExport as parse,EXPORT_BYTES} from '../public/context-import.mjs';
function msg(role,parts,more={}){return {author:{role},content:{content_type:"text",parts},...more};}
function row(){return {title:" Project one ",current_node:"c",mapping:{a:{parent:null,message:null},b:{parent:"a",message:msg("user",["Question"])},c:{parent:"b",message:msg("assistant",["Answer"])}}};}
const inspect = (...rows)=>parse(JSON.stringify(rows));
test("selected primary branch is oldest first",()=>assert.deepEqual(inspect(row()),{entries:[{title:"Project one",text:"User: Question\n\nAssistant: Answer",truncated:false}],skipped:0}));
test("object wrapper supported",()=>assert.equal(parse(JSON.stringify({conversations:[row()]})).entries.length,1));
test("alternates not imported",()=>{const r=row();r.mapping.d={parent:"b",message:msg("assistant",["private alternative"])};assert.doesNotMatch(inspect(r).entries[0].text,/alternative/);});
test("tool output skipped",()=>{const r=row();r.mapping.c.message=msg("tool",["tool result"]);assert.equal(inspect(r).entries[0].text,"User: Question");});
test("hidden assistant output skipped",()=>{const r=row();r.mapping.c.message.metadata={is_visually_hidden_from_conversation:true};assert.equal(inspect(r).entries[0].text,"User: Question");});
test("attachment objects and non-text messages skipped",()=>{const r=row();r.mapping.b.message=msg("user",[{asset_pointer:"hidden-file"},"Keep"]);r.mapping.c.message.content.content_type="multimodal_text";assert.equal(inspect(r).entries[0].text,"User: Keep");});
test("cycle rejected without partial import",()=>{const r=row();r.mapping.a.parent="c";assert.deepEqual(inspect(r),{entries:[],skipped:1});});
test("missing parent rejected without partial import",()=>{const r=row();r.mapping.b.parent="gone";assert.equal(inspect(r).skipped,1);});
test("inherited object keys not followed",()=>{const r=row();r.mapping.b.parent="toString";assert.equal(inspect(r).skipped,1);});
test("malformed exports fail clearly",()=>{assert.throws(()=>parse("{"),/valid JSON/);assert.throws(()=>parse("{}"),/conversation list/);});
test("UTF-8 file and entry caps",()=>{assert.throws(()=>parse("é".repeat(EXPORT_BYTES/2+1)),/12 MiB/);assert.throws(()=>inspect(...Array.from({length:5001},()=>null)),/5,000/);});
test("long conversation bounded and marked, recent content retained",()=>{const r=row();r.mapping.c.message=msg("assistant",["recent "+"x".repeat(20000)]);const [e]=inspect(r).entries;assert.equal(e.truncated,true);assert.ok(e.text.length<=12000);assert.match(e.text,/recent/);assert.doesNotMatch(e.text,/Question/);});
test("malformed entry skipped without losing a valid one",()=>assert.deepEqual(inspect(null,row()).entries,inspect(row()).entries));
test("removes control data but retains emoji and multilingual text",()=>{const r=row();r.mapping.c.message=msg("assistant",["नमस्ते\u0000 🙂"]);assert.match(inspect(r).entries[0].text,/नमस्ते 🙂/u);});
test("non-final channel assistant text is not a visible reply",()=>{const r=row();r.mapping.c.message.channel="analysis";assert.doesNotMatch(inspect(r).entries[0].text,/Answer/);});
test("tool-targeted assistant payload omitted even if text",()=>{const r=row();r.mapping.c.message.recipient="browser";assert.doesNotMatch(inspect(r).entries[0].text,/Answer/);});
test("explicit public final channel retained",()=>{const r=row();Object.assign(r.mapping.c.message,{channel:"final",recipient:"all"});assert.match(inspect(r).entries[0].text,/Answer/);});
test("Friday native export returns safe text preview",()=>assert.deepEqual(parse('{"version":1,"projects":[{"projectId":"original","title":"Demo","text":"Note"}]}'),{entries:[{title:"Demo",text:"Note",truncated:false}],skipped:0}));
test("Friday native export drops invalid rows and does not store IDs",()=>{const e=parse('{"version":1,"projects":[{"projectId":"first","title":"Good","text":"Valid"},{"title":"Empty","text":""}]}');assert.equal(e.skipped,1);assert.equal(e.entries[0].projectId,undefined);});
