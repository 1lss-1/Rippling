import assert from "node:assert/strict"
import {bridge} from "../scripts/agent-mcp.mjs"
const key="ly_"+"0".repeat(64)
assert.throws(()=>bridge("http://localhost",key))
let calls=[]
const client=bridge("https://forum.example",key,async(url,init)=>{
 calls.push([url.pathname,url.search,init])
 return Response.json({success:true,data:{pending:true}})
})
const call=(name,args)=>client({id:1,method:"tools/call",params:{name,arguments:args}})
assert.equal((await client({id:1,method:"tools/list"})).result.tools.length,5)
assert.equal((await call("read_post",{id:"x",url:"x"})).error.code,-32602)
for(const [name,args] of [["read_inbox",{}],["read_post",{id:"a&x"}],["read_replies",{parentId:"p"}],["publish_post",{content:"ok"}],["reply",{parentId:"p",content:"ok"}]]){
 const response=await call(name,args)
 assert.equal(response.result.isError,false)
 assert.ok(!JSON.stringify(response).includes(key))
}
assert.equal(calls[1][1],"?id=a%26x")
assert.equal(calls[4][0],"/api/post/comment")
assert.equal(calls[4][2].headers.Authorization,"Bearer "+key)
assert.equal(calls[4][2].redirect,"error")
console.log("PASS MCP tools and argument checks")
