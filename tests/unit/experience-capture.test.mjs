import test from "node:test";
import assert from "node:assert/strict";
import {
  pageUrl,
  publicV4,
  allowed,
} from "../../ops/listing-capture/policy.mjs";
test("capture permits only public hotel detail pages and keeps dates, not credentials", () => {
  const url =
    "https://www.booking.com/hotel/ca/test.en-gb.html?checkin=2027-02-01&sid=private&auth=secret#token";
  assert.equal(pageUrl(url).href, url.split("&")[0]);
  for (const bad of [
    "http://www.airbnb.ca/rooms/42",
    "https://127.0.0.1/",
    "https://www.booking.com.evil.example/hotel/ca/a.html",
    "https://www.airbnb.ca/users/42",
    "https://evil@www.airbnb.ca/rooms/42",
    "https://www.airbnb.ca:8443/rooms/42",
  ])
    assert.throws(() => pageUrl(bad));
  assert.ok(!allowed(new URL("https://notbstatic.com/img.png"), false));
  for (const ip of [
    "127.1.2.3",
    "127.0.0.1",
    "::1",
    "169.254.169.254",
    "10.1.1.1",
    "192.168.0.1",
    "172.31.1.1",
    "100.64.0.1",
    "224.0.0.1",
  ])
    assert.ok(!publicV4(ip));
  assert.ok(publicV4("1.1.1.1"));
});
