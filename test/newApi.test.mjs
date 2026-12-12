// Tests for the fork's additions, run against the built `dist/` with real
// ffmpeg and a fake Discord connection (no Discord account needed):
//   pnpm build && node --test test/
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
  playStream,
  playStream2,
  prepareStream,
  startStreamSession,
} from "../dist/index.js";

let dir;
let sample;

before(() => {
  dir = mkdtempSync(path.join(tmpdir(), "dvs-test-"));
  const srt = path.join(dir, "subs.srt");
  writeFileSync(srt, "1\n00:00:00,000 --> 00:00:05,000\nHello\n");
  sample = path.join(dir, "sample.mkv");
  // 2 s of video, two audio streams (440 Hz and 880 Hz) and one text subtitle.
  execFileSync("ffmpeg", [
    "-v", "error",
    "-f", "lavfi", "-i", "testsrc=size=320x240:rate=24:duration=2",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
    "-f", "lavfi", "-i", "sine=frequency=880:duration=2",
    "-i", srt,
    "-map", "0", "-map", "1", "-map", "2", "-map", "3",
    "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-c:s", "ass",
    sample,
  ]);
});

after(() => rmSync(dir, { recursive: true, force: true }));

function cmdlineOf(prepared) {
  return new Promise((resolve) => prepared.command.once("start", resolve));
}

function fakeConn() {
  const calls = { packetizer: 0, video: 0, audio: 0, speaking: [], attrs: [] };
  const conn = {
    calls,
    setPacketizer() {
      calls.packetizer++;
    },
    sendVideoFrame() {
      calls.video++;
    },
    sendAudioFrame() {
      calls.audio++;
    },
    mediaConnection: {
      setSpeaking(v) {
        calls.speaking.push(v);
      },
      setVideoAttributes(v) {
        calls.attrs.push(v);
      },
      streamer: { setStreamPreview: async () => {} },
    },
  };
  return conn;
}

function fakeStreamer(conn) {
  const calls = { create: 0, stop: 0 };
  return {
    calls,
    voiceConnection: { webRtcConn: conn },
    async createStream() {
      calls.create++;
      return conn;
    },
    stopStream() {
      calls.stop++;
    },
    signalVideo() {},
  };
}

const fast = { width: 320, height: 240, bitrateVideo: 500, bitrateVideoMax: 800 };

describe("prepareStream", () => {
  it("maps the chosen audio stream", async () => {
    const ac = new AbortController();
    const p = prepareStream(sample, { ...fast, audioStreamIndex: 1 }, ac.signal);
    const cmd = await cmdlineOf(p);
    ac.abort();
    await p.promise.catch(() => {});
    assert.match(cmd, /-map 0:a:1\?/);
  });

  it("puts extra video filters before scaling", async () => {
    const ac = new AbortController();
    const p = prepareStream(
      sample,
      { ...fast, videoFilters: ["subtitles=sample.mkv:si=0"] },
      ac.signal,
    );
    const cmd = await cmdlineOf(p);
    ac.abort();
    await p.promise.catch(() => {});
    assert.ok(
      cmd.indexOf("subtitles=sample.mkv:si=0") < cmd.indexOf("scale=320:240"),
      cmd,
    );
  });

  it("burns subtitles from the input file and finishes cleanly", async () => {
    const link = path.join(dir, "input.mkv");
    execFileSync("ln", ["-sf", sample, link]);
    const p = prepareStream(sample, {
      ...fast,
      videoFilters: [`subtitles=${link}:si=0`],
    });
    p.output.resume();
    await p.promise;
  });
});

describe("stream sessions", () => {
  it("plays several inputs on one session without restarting it", async () => {
    const conn = fakeConn();
    const streamer = fakeStreamer(conn);
    const session = await startStreamSession(streamer, { type: "go-live" });
    for (const audioStreamIndex of [0, 1]) {
      const before = conn.calls.video;
      const p = prepareStream(sample, { ...fast, audioStreamIndex });
      await playStream2(p.output, session.conn, { readrateInitialBurst: 10 });
      assert.ok(conn.calls.video > before, "video frames were sent");
    }
    assert.equal(streamer.calls.create, 1);
    assert.equal(streamer.calls.stop, 0);
    assert.ok(conn.calls.audio > 0);
    session.stopStream();
    session.stopStream();
    assert.equal(streamer.calls.stop, 1, "stopStream is idempotent");
    assert.deepEqual(conn.calls.attrs.at(-1), false);
  });

  it("an aborted input leaves the session open", async () => {
    const conn = fakeConn();
    const streamer = fakeStreamer(conn);
    const session = await startStreamSession(streamer);
    const ac = new AbortController();
    const p = prepareStream(sample, fast, ac.signal);
    const play = playStream2(p.output, session.conn, {}, ac.signal);
    setTimeout(() => ac.abort(), 300);
    await assert.rejects(play);
    assert.equal(streamer.calls.stop, 0);
    session.stopStream();
  });

  it("playStream still starts and stops its own session", async () => {
    const conn = fakeConn();
    const streamer = fakeStreamer(conn);
    const p = prepareStream(sample, fast);
    await playStream(p.output, streamer, { readrateInitialBurst: 10 });
    assert.equal(streamer.calls.create, 1);
    assert.equal(streamer.calls.stop, 1);
  });
});
