import { PassThrough, type Readable } from "node:stream";
import { FFmpegCommand } from "fluent-ffmpeg-simplified";
import type { Streamer } from "../client/index.js";
import type { WebRtcConnWrapper } from "../client/voice/WebRtcWrapper.js";
import type { SupportedVideoCodec } from "../utils.js";
import type { EncoderSettingsGetter } from "./encoders/index.js";
import type { VideoStreamInfo } from "./LibavDemuxer.js";
export type PrepareStreamOptions = {
    /**
     * Disable video transcoding
     * If enabled, all video related settings have no effects, and the input
     * video stream is used as-is.
     *
     * You need to ensure that the video stream has the right properties
     * (keyframe every 1s, B-frames disabled). Failure to do so will result in
     * a glitchy stream, or degraded performance
     */
    noTranscoding: boolean;
    /**
     * Video width
     */
    width: number;
    /**
     * Video height
     */
    height: number;
    /**
     * Video frame rate
     */
    frameRate?: number;
    /**
     * Video codec
     */
    videoCodec: SupportedVideoCodec;
    /**
     * Video average bitrate in kbps
     */
    bitrateVideo: number;
    /**
     * Video max bitrate in kbps
     */
    bitrateVideoMax: number;
    /**
     * Audio bitrate in kbps
     */
    bitrateAudio: number;
    /**
     * Enable audio output
     */
    includeAudio: boolean;
    /**
     * Functions to get encoder settings
     * This function will receive the average and max bitrate as the input, and
     * returns an object containing encoder settings for the supported codecs
     */
    encoder: EncoderSettingsGetter;
    /**
     * Enable hardware accelerated decoding
     */
    hardwareAcceleratedDecoding: boolean;
    /**
     * Add some options to minimize latency
     */
    minimizeLatency: boolean;
    /**
     * Custom headers for HTTP requests
     */
    customHeaders: Record<string, string>;
    /**
     * Index of the audio stream to play, counted among the input's audio
     * streams (0 = first audio stream). Ignored when `includeAudio` is false.
     */
    audioStreamIndex: number;
    /**
     * Extra video filters, applied before scaling (for example `subtitles=...`
     * to burn in subtitles). Ignored when `noTranscoding` is enabled.
     *
     * The values are passed to ffmpeg's filter graph as-is: escape or avoid
     * special characters (`:`, `,`, `'`, `\\`, `[`, `]`, `;`) in any file path.
     */
    videoFilters: string[];
    /**
     * Custom input options to pass directly to ffmpeg
     * These will be added to the command before other options
     */
    customInputOptions: string[];
    /**
     * Custom ffmpeg flags/options to pass directly to ffmpeg
     * These will be added to the command after other options
     */
    customFfmpegFlags: string[];
    /**
     * FFmpeg log level
     */
    logLevel: "quiet" | "panic" | "fatal" | "error" | "warning" | "info" | "verbose" | "debug" | "trace";
};
export type Controller = {
    volume: number;
    setVolume(newVolume: number): Promise<boolean>;
};
export declare function prepareStream(input: string | Readable, options?: Partial<PrepareStreamOptions>, cancelSignal?: AbortSignal): {
    command: FFmpegCommand;
    output: PassThrough;
    promise: Promise<unknown>;
    controller: {
        readonly volume: number;
        setVolume(newVolume: number): Promise<boolean>;
    };
};
export type StartStreamSessionOptions = {
    /**
     * Set stream type as "Go Live" or camera stream
     */
    type: "go-live" | "camera";
};
export type StreamSession = {
    conn: WebRtcConnWrapper;
    stopStream: () => void;
};
export type PlayStreamOptions = {
    /**
     * Set format of the stream
     */
    format: "matroska" | "nut";
    /**
     * Override video width sent to Discord.
     *
     * DO NOT SPECIFY UNLESS YOU KNOW WHAT YOU'RE DOING!
     */
    width: number | ((v: VideoStreamInfo) => number);
    /**
     * Override video height sent to Discord.
     *
     * DO NOT SPECIFY UNLESS YOU KNOW WHAT YOU'RE DOING!
     */
    height: number | ((v: VideoStreamInfo) => number);
    /**
     * Override video frame rate sent to Discord.
     *
     * DO NOT SPECIFY UNLESS YOU KNOW WHAT YOU'RE DOING!
     */
    frameRate: number | ((v: VideoStreamInfo) => number);
    /**
     * Same as ffmpeg's `readrate_initial_burst` command line flag
     *
     * See https://ffmpeg.org/ffmpeg.html#:~:text=%2Dreadrate_initial_burst
     */
    readrateInitialBurst: number | undefined;
    /**
     * Enable stream preview from input stream (experimental)
     */
    streamPreview: boolean;
};
/**
 * Start a stream (Go Live or camera) without playing anything yet.
 *
 * Several inputs can then be played one after another with
 * {@link playStream2} on the same session, so viewers stay connected between
 * them. Call `stopStream()` when done.
 *
 * Backport of Discord-RE/Discord-video-stream#243.
 */
export declare function startStreamSession(streamer: Streamer, options?: Partial<StartStreamSessionOptions>): Promise<StreamSession>;
/**
 * Play one input on an existing stream session. The session stays open when
 * the input ends or `cancelSignal` aborts.
 */
export declare function playStream2(input: Readable, conn: WebRtcConnWrapper, options?: Partial<PlayStreamOptions>, cancelSignal?: AbortSignal): Promise<void>;
/**
 * Start a stream session, play one input on it, then stop the session.
 */
export declare function playStream(input: Readable, streamer: Streamer, options?: Partial<PlayStreamOptions & StartStreamSessionOptions>, cancelSignal?: AbortSignal): Promise<void>;
