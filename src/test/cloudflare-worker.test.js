import test from "node:test";
import assert from "node:assert/strict";
import worker from "../workers/ppc-clarity-data.js";

const ADDRESS="0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const SECRET="worker-service-secret";

function makeEnv(results) {
  let queryAddress=null;
  const DB={
    prepare(sql) {
      assert.match(sql,/SELECT endpoint FROM alert_push_subscriptions/);
      return {
        bind(address) {
          queryAddress=address;
          return { all:async()=>({results}) };
        }
      };
    }
  };
  return {env:{PPC_SERVICE_SECRET:SECRET,DB},getQueryAddress:()=>queryAddress};
}

test("Cloudflare Worker reports push status for the authenticated account only", async () => {
  const mock=makeEnv([{endpoint:"https://push.example/subscription"}]);
  const request=new Request("https://worker.example/push-subscriptions?address="+ADDRESS,{
    method:"GET",headers:{"x-ppc-service":SECRET}
  });
  const response=await worker.fetch(request,mock.env,{});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{enabled:true});
  assert.equal(mock.getQueryAddress(),ADDRESS);
});

test("Cloudflare Worker reports push disabled when the account has no subscription", async () => {
  const mock=makeEnv([]);
  const request=new Request("https://worker.example/push-subscriptions?address="+ADDRESS,{
    method:"GET",headers:{"x-ppc-service":SECRET}
  });
  const response=await worker.fetch(request,mock.env,{});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{enabled:false});
});

test("Cloudflare Worker rejects invalid account addresses and missing service credentials", async () => {
  const mock=makeEnv([]);
  const invalid=new Request("https://worker.example/push-subscriptions?address=not-an-address",{
    method:"GET",headers:{"x-ppc-service":SECRET}
  });
  const invalidResponse=await worker.fetch(invalid,mock.env,{});
  assert.equal(invalidResponse.status,400);
  const unauthorized=new Request("https://worker.example/push-subscriptions?address="+ADDRESS);
  const unauthorizedResponse=await worker.fetch(unauthorized,mock.env,{});
  assert.equal(unauthorizedResponse.status,401);
});
