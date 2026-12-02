/**
 * Browser half of `dsh-agent-map`.
 *
 * The right-sidebar tab that draws the current session as a live map. A Host
 * projection (`agentMap`) folds the durable session log into a bounded feed of
 * turns, steps, calls, jobs, hooks and subagents; this module renders that feed
 * as one of three stages - a radial orbit, a set of lanes, or a tile grid - and
 * lists the events underneath.
 *
 * The drawing follows one rule: the map shows where the work is going, the feed
 * shows what happened. Motion is drawn by the browser (SMIL + CSS), so a pulse
 * never needs a React render to fly.
 */
window.__ModuleLoader__.load({
  id: 'dsh-agent-map',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React

    const NS = 'dsh-agent-map'
    const ID = 'dsh-agent-map'
    const KIND = 'agent-map'
    const MAP_KEY = 'agentMap'
    const SKIN_KEY = 'dsh-agent-map.skin'
    const FEED_LIMIT = 44
    const PULSE_MS = 800
    const GLOW_MS = 3200

    const STATIONS = ['you', 'files', 'shell', 'web', 'agents', 'skills', 'memory', 'tools', 'hooks']
    const SKINS = ['pulse']

    /** Station glyphs, drawn on a 24-unit box around the node centre. */
    const ICONS = {
      you: [['path', 'M12 5.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8'], ['path', 'M5.6 20c.4-3.7 3-6.1 6.4-6.1s6 2.4 6.4 6.1']],
      files: [['path', 'M7.2 3.8h6.4l4 4v12.4H7.2z'], ['path', 'M13.4 3.8v4.2h4.2']],
      shell: [['path', 'M5.4 8.2 9.4 12l-4 3.8'], ['path', 'M12.6 17.8h6.2']],
      web: [['circle', 12, 12, 7.4], ['path', 'M4.8 12h14.4'], ['path', 'M12 4.6c2.2 2 3.3 4.5 3.3 7.4s-1.1 5.4-3.3 7.4c-2.2-2-3.3-4.5-3.3-7.4S9.8 6.6 12 4.6']],
      agents: [['circle', 7.4, 8.6, 2.1], ['circle', 16.6, 8.6, 2.1], ['circle', 12, 16.4, 2.1], ['path', 'M9.2 9.6 10.6 14.4'], ['path', 'M14.8 9.6 13.4 14.4'], ['path', 'M9.4 8.6h5.2']],
      skills: [['path', 'M13.4 3.6 6.6 13.4h4.2l-.8 7 6.8-9.8h-4.2z']],
      memory: [['path', 'M8.4 8.4h7.2v7.2H8.4z'], ['path', 'M10.4 4.8v3.6M13.6 4.8v3.6M10.4 15.6v3.6M13.6 15.6v3.6M4.8 10.4h3.6M4.8 13.6h3.6M15.6 10.4h3.6M15.6 13.6h3.6']],
      tools: [['path', 'M4.4 8.2h15.2'], ['path', 'M4.4 15.8h15.2'], ['circle', 9.2, 8.2, 2.2], ['circle', 15, 15.8, 2.2]],
      hooks: [['path', 'M12 4.2v9.4a3.6 3.6 0 0 0 7.2 0v-2']],
    }

    /** One hue per station, used only while it is working or just answered. */
    const TINT = {
      you: '#3b82f6', files: '#0ea5e9', shell: '#8b5cf6', web: '#14b8a6',
      agents: '#f97316', skills: '#ec4899', memory: '#10b981', tools: '#6366f1',
      hooks: '#eab308',
    }

    /** @returns the tint of one station. */
    function tintOf(key) {
      return TINT[key] || 'var(--am-accent)'
    }

    /** Stable selector: the projection view is the unit state itself. */
    const identity = (value) => value

    const COPY = {
      zh: {
        title: '活动地图',
        'guide.title': '活动地图',
        'guide.description': '把 Agent 这一轮在做什么画成一张地图：站点、脉冲与活动流。',
        live: '运行中',
        idle: '空闲',
        pause: '暂停动效',
        resume: '恢复动效',
        empty: '还没有可显示的活动',
        'empty.hint': '发一条消息，这里就会亮起来。',
        ctx: '上下文',
        'row.turn': '回合',
        'row.model': '模型',
        'row.you': '你',
        'row.compact': '压缩上下文',
        'row.job': '后台任务',
        'row.cmd': '命令',
        'row.tool': '工具',
        'skin.pulse': '光脉',
        'page.map': '地图',
        'page.flow': '流程',
        'skin.label': '外观',
        'stations.you': '你',
        'stations.files': '文件',
        'stations.shell': '终端',
        'stations.web': '网络',
        'stations.agents': '子代理',
        'stations.skills': '技能',
        'stations.memory': '记忆',
        'stations.tools': '工具',
        'stations.hooks': '钩子',
      },
      en: {
        title: 'Agent map',
        'guide.title': 'Agent map',
        'guide.description': 'What the agent is doing right now, drawn as a map: stations, pulses and a feed.',
        live: 'live',
        idle: 'idle',
        pause: 'Pause motion',
        resume: 'Resume motion',
        empty: 'No activity yet',
        'empty.hint': 'Send a message and this lights up.',
        ctx: 'context',
        'row.turn': 'turn',
        'row.model': 'model',
        'row.you': 'you',
        'row.compact': 'compact context',
        'row.job': 'background job',
        'row.cmd': 'command',
        'row.tool': 'tool',
        'skin.pulse': 'Pulse',
        'page.map': 'Map',
        'page.flow': 'Flow',
        'skin.label': 'Appearance',
        'stations.you': 'you',
        'stations.files': 'files',
        'stations.shell': 'shell',
        'stations.web': 'web',
        'stations.agents': 'agents',
        'stations.skills': 'skills',
        'stations.memory': 'memory',
        'stations.tools': 'tools',
        'stations.hooks': 'hooks',
      },
    }

    const CSS = `
.am-root{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family);font-size:var(--dsw-font-xxs-12);--am-accent:var(--dsw-alias-trajectory-accent);--am-ink:var(--dsw-alias-label-primary);--am-sub:var(--dsw-alias-label-tertiary);--am-cap:var(--dsw-alias-label-caption);--am-track:var(--dsw-alias-border-l2);--am-hair:var(--dsw-alias-border-l1);--am-ground:var(--dsw-alias-bg-base);--am-error:var(--dsw-alias-state-error-primary)}
.am-head{display:flex;align-items:center;gap:7px;padding:9px 12px 8px;min-height:32px}
.am-status{display:inline-flex;align-items:center;gap:6px;font-size:var(--dsw-font-xxxs-11);letter-spacing:.07em;text-transform:uppercase;color:var(--am-sub);white-space:nowrap}
.am-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-dimmed);transition:background .3s ease}
.am-dot[data-on="true"]{background:var(--am-accent);animation:am-breathe 2.6s ease-in-out infinite}
.am-model{font-size:var(--dsw-font-xxxs-11);color:var(--am-cap);max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.am-badge{font-size:var(--dsw-font-xxxs-11);font-variant-numeric:tabular-nums;color:var(--am-cap);white-space:nowrap}
.am-badge[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary)}
.am-badge[data-tone="error"]{color:var(--am-error)}
.am-tools{margin-left:auto;display:inline-flex;align-items:center;gap:3px}
.am-pages{display:inline-flex;align-items:center;gap:1px;padding:2px;border:1px solid var(--am-hair);border-radius:7px;background:var(--am-ground)}
.am-page{display:inline-flex;align-items:center;justify-content:center;width:24px;height:20px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--am-cap);cursor:pointer}
.am-page:hover{color:var(--am-sub)}
.am-page[data-on="true"]{color:var(--am-accent);background:color-mix(in srgb, var(--am-accent) 10%, transparent)}
.am-skins{display:inline-flex;gap:0;padding:2px;border-radius:999px;border:1px solid var(--am-hair);background:color-mix(in srgb, var(--dsw-alias-label-primary) 2.5%, transparent)}
.am-skin{appearance:none;border:0;background:transparent;color:var(--am-cap);width:21px;height:21px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:color .15s ease,background .15s ease}
.am-skin:hover{color:var(--am-ink);background:var(--dsw-alias-interactive-bg-hover)}
.am-skin[data-on="true"]{color:var(--am-accent);background:color-mix(in srgb, var(--am-accent) 11%, transparent)}
.am-toggle{appearance:none;border:0;background:transparent;color:var(--am-cap);width:21px;height:21px;border-radius:999px;cursor:pointer;font-size:9px;line-height:1}
.am-toggle:hover{color:var(--am-ink);background:var(--dsw-alias-interactive-bg-hover)}
.am-stage{position:relative;margin:0 auto 6px;padding:0 2px;width:100%;max-width:620px;box-sizing:border-box;flex:none}
.am-svg{display:block;width:100%;height:auto;overflow:visible}
.am-contour{fill:none;stroke:var(--am-track);stroke-width:.7;opacity:.5;stroke-dasharray:2 5}
.am-spoke{stroke:var(--am-track);stroke-linecap:round}
.am-spoke[data-lit="true"]{stroke:color-mix(in srgb, var(--am-accent) 55%, var(--am-track))}
.am-pulse{fill:var(--am-accent)}
.am-pulse[data-error="true"]{fill:var(--am-error)}
.am-return{fill:none;stroke:var(--am-accent);stroke-width:1.1;opacity:.45}
.am-node-disc{fill:var(--dsw-alias-bg-base);stroke:var(--am-track);stroke-width:1.1}
.am-node-ring{fill:none;stroke:var(--am-accent);stroke-width:1.3}
.am-halo{fill:color-mix(in srgb, var(--am-accent) 16%, transparent)}
.am-halo[data-error="true"]{fill:color-mix(in srgb, var(--am-error) 16%, transparent)}
.am-beat{fill:none;stroke:var(--am-accent);stroke-width:1.3}
.am-beat[data-error="true"]{stroke:var(--am-error)}
.am-hand{stroke:var(--am-accent);opacity:.9;stroke-linecap:round}
.am-glyph{fill:none;stroke:var(--am-cap);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;transition:stroke .25s ease}
.am-glyph[data-lit="true"]{stroke:var(--am-accent)}
.am-glyph[data-error="true"]{stroke:var(--am-error)}
.am-name{font-size:13.5px;letter-spacing:.01em;fill:var(--am-cap);paint-order:stroke;stroke:var(--am-ground);stroke-width:4;stroke-linejoin:round;transition:fill .25s ease}
.am-name[data-lit="true"]{fill:var(--am-ink)}
.am-name[data-error="true"]{fill:var(--am-error)}
.am-count{font-size:11px;font-variant-numeric:tabular-nums;fill:var(--am-cap);paint-order:stroke;stroke:var(--am-ground);stroke-width:4}
.am-count[data-lit="true"]{fill:color-mix(in srgb, var(--am-accent) 80%, var(--am-ink))}
.am-count[data-error="true"]{fill:var(--am-error)}
.am-corner{fill:var(--dsw-alias-bg-base);stroke:var(--am-accent);stroke-width:1}
.am-corner-label{font-size:10.5px;fill:var(--am-accent);paint-order:stroke;stroke:var(--am-ground);stroke-width:3.5}
.am-corner-fault{fill:var(--am-error)}
.am-corner-fault-label{font-size:10px;font-weight:700;fill:var(--dsw-alias-bg-base)}
.am-core-disc{fill:color-mix(in srgb, var(--am-accent) 4%, var(--dsw-alias-bg-base));stroke:var(--am-track);stroke-width:1.1}
.am-core-track{fill:none;stroke:var(--am-hair);stroke-width:2.6}
.am-core-arc{fill:none;stroke:var(--am-accent);stroke-width:2.6;stroke-linecap:round;transition:stroke .3s ease}
.am-core-arc[data-level="warn"]{stroke:var(--dsw-alias-state-warn-primary)}
.am-core-arc[data-level="hot"]{stroke:var(--am-error)}
.am-core-glow{fill:none;stroke:var(--am-accent);stroke-width:7;opacity:.10;stroke-linecap:round}
.am-core-ring{fill:none;stroke:var(--am-accent);stroke-width:1;stroke-dasharray:1.2 6;opacity:.3;animation:am-spin 18s linear infinite;transform-box:fill-box;transform-origin:center}
.am-core-value{font-size:23px;font-weight:600;font-variant-numeric:tabular-nums;fill:var(--am-ink);letter-spacing:-.02em}
.am-core-unit{font-size:10px;letter-spacing:.16em;text-transform:uppercase;fill:var(--am-cap);paint-order:stroke;stroke:var(--am-ground);stroke-width:3}
.am-ps-field{fill:color-mix(in srgb, var(--am-accent) 3%, transparent)}
.am-ps-orbit{fill:none;stroke:var(--am-hair);stroke-width:1}
.am-ps-orbit-in{stroke-dasharray:1.5 6;opacity:.8}
.am-ps-trail{fill:none;stroke:color-mix(in srgb, var(--am-ink) 20%, transparent);stroke-width:1.4;stroke-linecap:round}
.am-ps-trail-dot{fill:color-mix(in srgb, var(--am-ink) 38%, transparent)}
.am-ps-spoke{stroke:var(--am-track);stroke-linecap:round}
.am-ps-core-glow{fill:color-mix(in srgb, var(--am-accent) 9%, transparent);animation:am-ps-breathe 3.6s ease-in-out infinite}
.am-ps-core{fill:color-mix(in srgb, var(--am-accent) 7%, var(--dsw-alias-bg-base));stroke:color-mix(in srgb, var(--am-accent) 24%, var(--am-track));stroke-width:1.2}
.am-ps-core-track{fill:none;stroke:var(--am-hair);stroke-width:2.4}
.am-ps-core-arc{fill:none;stroke:var(--am-accent);stroke-width:2.4;stroke-linecap:round}
.am-ps-core-arc[data-level="warn"]{stroke:var(--dsw-alias-state-warn-primary)}
.am-ps-core-arc[data-level="hot"]{stroke:var(--am-error)}
.am-ps-core-lane{fill:none;stroke:var(--am-hair);stroke-width:1}
.am-ps-sweep{fill:none;stroke:var(--am-accent);stroke-width:2;stroke-linecap:round;opacity:.6}
.am-ps-core-value{font-size:24px;font-weight:600;font-variant-numeric:tabular-nums;fill:var(--am-ink);letter-spacing:-.02em}
.am-ps-core-unit{font-size:9.5px;letter-spacing:.18em;text-transform:uppercase;fill:var(--am-cap)}
.am-ps-halo{fill:color-mix(in srgb, var(--am-accent) 16%, transparent)}
.am-ps-beat{fill:none;stroke:var(--am-accent);stroke-width:1.3}
.am-ps-hand{stroke-width:2;stroke-linecap:round;opacity:.9}
.am-ps-node{fill:var(--dsw-alias-bg-base);stroke:var(--am-track);stroke-width:1.1}
.am-ps-node[data-lit="true"]{stroke-width:1.5}
.am-ps-glyph{fill:none;stroke:var(--am-cap);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.am-ps-name{font-size:12.5px;fill:var(--am-cap);paint-order:stroke;stroke:var(--am-ground);stroke-width:4;stroke-linejoin:round}
.am-ps-name[data-lit="true"]{fill:var(--am-ink)}
.am-ps-count{font-size:10.5px;font-variant-numeric:tabular-nums;fill:var(--am-cap);paint-order:stroke;stroke:var(--am-ground);stroke-width:4}
.am-ps-count[data-lit="true"]{fill:color-mix(in srgb, var(--am-accent) 70%, var(--am-ink))}
@keyframes am-ps-spin{to{transform:rotate(360deg)}}
@keyframes am-ps-breathe{0%,100%{opacity:.55}50%{opacity:1}}
.am-now{display:flex;align-items:baseline;gap:7px;padding:2px 14px 6px;font-size:var(--dsw-font-xxs-12);color:var(--am-sub);max-width:620px;margin:0 auto;width:100%;box-sizing:border-box}
.am-now-dot{width:5px;height:5px;border-radius:50%;background:var(--am-accent);flex:none;transform:translateY(-2px)}
.am-now-station{color:var(--am-ink);flex:none}
.am-now-text{color:var(--am-sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.am-now-time{margin-left:auto;color:var(--am-cap);font-variant-numeric:tabular-nums;flex:none;font-size:var(--dsw-font-xxxs-11)}
.am-crash{display:flex;flex-direction:column;gap:6px;padding:16px 14px;color:var(--am-error);font-size:12px;line-height:1.5}
.am-crash-title{font-weight:600}
.am-crash-msg{color:var(--am-sub);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;word-break:break-word}
.am-feed{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:6px 12px 14px;border-top:1px solid var(--am-hair);scrollbar-width:thin}
.am-feed::-webkit-scrollbar{width:8px}
.am-feed::-webkit-scrollbar-thumb{background:var(--am-track);border-radius:4px}
.am-turn{display:flex;align-items:center;gap:8px;margin:9px 0 3px;color:var(--am-cap);font-size:9.5px;letter-spacing:.1em;text-transform:uppercase}
.am-turn:first-child{margin-top:1px}
.am-turn::after{content:'';flex:1;height:1px;background:var(--am-hair)}
.am-row{display:grid;grid-template-columns:11px 1fr auto;align-items:baseline;gap:6px;padding:2px 5px;margin:0 -5px;border-radius:5px;line-height:1.55}
.am-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.am-glyph-s{font-size:9.5px;line-height:1.55;color:var(--am-cap);text-align:center;transition:color .2s ease}
.am-row[data-state="running"] .am-glyph-s{color:var(--am-accent);animation:am-blink 1.5s ease-in-out infinite}
.am-row[data-state="failed"] .am-glyph-s{color:var(--am-error)}
.am-name-row{font-size:var(--dsw-font-xxs-12);color:var(--am-ink);white-space:nowrap}
.am-row[data-state="running"] .am-name-row{color:var(--am-accent)}
.am-row[data-kind="note"] .am-name-row{color:var(--am-sub);font-size:var(--dsw-font-xxxs-11)}
.am-hint{font-size:var(--dsw-font-xxxs-11);color:var(--am-cap);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-left:5px}
.am-right{font-size:9.5px;font-variant-numeric:tabular-nums;color:var(--am-cap);white-space:nowrap;padding-left:6px}
.am-row[data-state="failed"] .am-right{color:var(--am-error)}
.am-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;color:var(--am-cap);text-align:center;padding:26px}
.am-empty-title{color:var(--am-sub);font-size:var(--dsw-font-xxs-12)}
.am-empty-hint{font-size:var(--dsw-font-xxxs-11);max-width:210px;line-height:1.6}
.am-route{fill:none;stroke:color-mix(in srgb, var(--am-ink) 16%, transparent);stroke-width:1.3;stroke-linecap:round;stroke-dasharray:3 6;animation:am-trail 1.8s linear infinite}
.am-route-dot{fill:color-mix(in srgb, var(--am-ink) 34%, transparent)}
.am-ripple{fill:none;stroke-width:1.4}
.am-user-ring{fill:none;stroke:var(--am-accent);stroke-width:1.2}
.am-flow{position:relative;display:block;overflow-y:auto;padding:22px 18px;flex:1;min-height:0;}
.am-flow-canvas{position:relative;width:100%;margin:0 auto}
.am-flow::-webkit-scrollbar{display:none}
.am-flow-wires{position:absolute;inset:0;pointer-events:none;overflow:visible}
.am-flow-edge{fill:none;stroke:color-mix(in srgb, var(--am-ink) 62%, transparent);stroke-width:1.5}
.am-flow-edge[data-reply="true"]{stroke-dasharray:4 3.5}
.am-flow-edge[data-live="true"]{filter:drop-shadow(0 0 1px currentColor)}
.am-flow-arrow{fill:currentColor}
.am-flow-edge-count{font-size:9px;font-weight:600;fill:var(--am-sub);text-anchor:middle;paint-order:stroke;stroke:var(--am-ground);stroke-width:4px;stroke-linejoin:round}
.am-flow-step[data-current="true"]{box-shadow:0 0 0 3px color-mix(in srgb, var(--am-accent) 18%, transparent)}
.am-flow-step[data-current="true"]::after{content:'';position:absolute;right:7px;top:7px;width:5px;height:5px;border-radius:50%;background:var(--am-accent)}
.am-flow-step{position:absolute;box-sizing:border-box;z-index:1;display:flex;flex-direction:column;justify-content:center;gap:2px;min-width:0;max-width:none;padding:6px 9px 7px 15px;border-radius:7px;border:1px solid color-mix(in srgb, var(--am-ink) 22%, transparent);background:var(--am-ground);transition:border-color .25s ease,background .25s ease,box-shadow .25s ease}
.am-flow-rail{position:absolute;left:5px;top:9px;bottom:9px;width:3px;border-radius:2px;background:var(--am-node);opacity:.75}
.am-flow-step[data-state="active"] .am-flow-rail,
.am-flow-step[data-state="failed"] .am-flow-rail{opacity:1}
.am-flow-step[data-state="active"]{border-color:var(--am-node);background:color-mix(in srgb, var(--am-node) 9%, var(--am-ground));box-shadow:0 0 0 3px color-mix(in srgb, var(--am-node) 10%, transparent)}
.am-flow-step[data-state="failed"]{border-color:color-mix(in srgb, var(--am-error) 70%, transparent);background:color-mix(in srgb, var(--am-error) 9%, var(--am-ground))}
.am-flow-index{position:absolute;right:6px;top:5px;font-size:8px;line-height:1;font-variant-numeric:tabular-nums;color:var(--am-cap)}
.am-flow-step[data-state="active"] .am-flow-index{color:var(--am-accent);opacity:1}
.am-flow-step[data-state="failed"] .am-flow-index{color:var(--am-error);opacity:1}
.am-flow-label{font-size:12px;font-weight:500;color:var(--am-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.am-flow-step[data-state="active"] .am-flow-label{color:var(--am-node)}
.am-flow-step[data-state="failed"] .am-flow-label{color:var(--am-error)}
.am-flow-count{margin-left:5px;font-size:9.5px;font-weight:600;color:var(--am-sub)}
.am-flow-detail{font-size:10.5px;color:var(--am-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.am-flow-step[data-state="active"] .am-flow-detail{color:color-mix(in srgb, var(--am-node) 70%, var(--am-ink))}
.am-flow-meta{font-size:10px;color:var(--am-sub);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.am-flow-step[data-state="active"]{z-index:1}
@keyframes am-trail{to{stroke-dashoffset:-18}}
@keyframes am-step{0%{transform:translateX(0);opacity:0}25%{opacity:1}100%{transform:translateX(15px);opacity:0}}
.am-empty-mark{opacity:.45}
@keyframes am-breathe{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb, var(--am-accent) 40%, transparent)}55%{box-shadow:0 0 0 3px color-mix(in srgb, var(--am-accent) 0%, transparent)}}
@keyframes am-blink{0%,100%{opacity:1}50%{opacity:.3}}
@keyframes am-spin{to{transform:rotate(360deg)}}
@keyframes am-travel{0%{transform:translateX(-40%)}100%{transform:translateX(320%)}}
@media (prefers-reduced-motion:reduce){.am-root *{animation-duration:.001s !important;animation-iteration-count:1 !important}}
`

    // ---------------------------------------------------------------- helpers

    /** @returns formatted duration. */
    function fmtMs(ms) {
      if (!Number.isFinite(ms) || ms < 0) return ''
      if (ms < 1000) return `${Math.round(ms)} ms`
      if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`
      const m = Math.floor(ms / 60000)
      const s = Math.round((ms % 60000) / 1000)
      return `${m}m ${s}s`
    }

    /** @returns formatted token count. */
    function fmtK(tokens) {
      if (!Number.isFinite(tokens) || tokens <= 0) return '0'
      if (tokens < 1000) return String(Math.round(tokens))
      if (tokens < 1000000) return `${(tokens / 1000).toFixed(tokens < 10000 ? 1 : 0)}k`
      return `${(tokens / 1000000).toFixed(1)}M`
    }

    const n1 = (value) => Math.round(value * 10) / 10

    function polar(cx, cy, r, deg) {
      const rad = (deg * Math.PI) / 180
      return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)]
    }

    function arcPath(cx, cy, r, fromDeg, toDeg) {
      const [x1, y1] = polar(cx, cy, r, fromDeg)
      const [x2, y2] = polar(cx, cy, r, toDeg)
      const large = Math.abs(toDeg - fromDeg) > 180 ? 1 : 0
      const sweep = toDeg >= fromDeg ? 1 : 0
      return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${x2.toFixed(2)} ${y2.toFixed(2)}`
    }

    function loadSkin() {
      try {
        const stored = window.localStorage.getItem(SKIN_KEY)
        if (stored !== null && SKINS.includes(stored)) return stored
      } catch {
        // Private mode or a locked store: fall back to the default skin.
      }
      return SKINS[0]
    }

    function saveSkin(skin) {
      try {
        window.localStorage.setItem(SKIN_KEY, skin)
      } catch {
        // Nothing to persist into; the choice lasts for this mount.
      }
    }

    // ------------------------------------------------------------- derivation

    /**
     * Fold the projection rows into the model every skin renders.
     * @param state - the `agentMap` projection state.
     * @param now - wall clock for running durations, glow and return pulses.
     * @returns the render model.
     */
    function derive(state, now) {
      const rows = state && Array.isArray(state.rows) ? state.rows : []
      const stats = new Map()
      const statsOf = (key) => {
        let entry = stats.get(key)
        if (entry === undefined) {
          entry = { calls: 0, errors: 0, running: 0, since: 0, lastEnd: 0, lastMs: 0, lastHint: '', lastId: 0 }
          stats.set(key, entry)
        }
        return entry
      }
      const flash = new Map()
      let latestCall

      for (const row of rows) {
        if (row.k === 'user') statsOf('you').calls += 1
        if (row.k !== 'call' || typeof row.s !== 'string') continue
        latestCall = row
        const entry = statsOf(row.s)
        entry.calls += 1
        entry.lastId = row.id
        if (row.a !== undefined) entry.lastHint = row.a
        if (row.t1 === undefined) {
          entry.running += 1
          if (entry.since === 0 || row.t0 < entry.since) entry.since = row.t0
        } else {
          if (row.ok === false) entry.errors += 1
          if (row.t1 > entry.lastEnd) {
            entry.lastEnd = row.t1
            entry.lastMs = row.t1 - row.t0
          }
          flash.set(row.s, row)
        }
      }

      // the road the session took: the last few stations, in order, without repeats
      const route = []
      for (const row of rows) {
        if (row.k !== 'call' || typeof row.s !== 'string') continue
        if (route[route.length - 1] !== row.s) route.push(row.s)
      }
      const trail = route.slice(-5)

      // the current turn, for the flow strip. The turn marker can be trimmed
      // out of the feed on a long session, so the host keeps its id around.
      let turnStart = -1
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (rows[i].k === 'turn') { turnStart = i; break }
      }
      if (turnStart < 0 && typeof state.turnSeq === 'number' && state.turnSeq > 0) {
        turnStart = rows.findIndex((row) => row.id >= state.turnSeq)
      }
      // an older cached projection has no marker at all: fall back to the last
      // prompt rather than showing nothing
      if (turnStart < 0) {
        for (let i = rows.length - 1; i >= 0; i -= 1) {
          if (rows[i].k === 'user') { turnStart = i; break }
        }
      }
      if (turnStart < 0) turnStart = 0
      while (turnStart > 0 && rows[turnStart - 1].k === 'user') turnStart -= 1
      const turnRows = rows.length === 0 ? [] : rows.slice(turnStart)
      const lastUser = (() => {
        for (let i = rows.length - 1; i >= 0; i -= 1) {
          if (rows[i].k === 'user') return rows[i].t0
        }
        return 0
      })()
      let subRunning = 0
      for (const row of rows) {
        if (row.k === 'sub' && row.t1 === undefined) subRunning += 1
      }

      const jobs = typeof state.jobs === 'number' ? state.jobs : 0
      if (jobs > 0) {
        const shell = statsOf('shell')
        shell.running = Math.max(shell.running, 1)
        if (shell.since === 0) shell.since = state.jobSince > 0 ? state.jobSince : now
      }

      return {
        rows,
        latestCall,
        trail,
        turnRows,
        lastUserAt: lastUser,
        subRunning,
        stats,
        jobs,
        /** @returns the row that just landed on this station, while its glow lasts. */
        recentOf: (key) => {
          const row = flash.get(key)
          return row !== undefined && now - row.t1 < GLOW_MS ? row : undefined
        },
        running: state !== undefined && state.running === true,
        turn: state !== undefined ? state.turn : 0,
        errors: state !== undefined ? state.errors : 0,
        model: state !== undefined ? state.model : '',
        context: state !== undefined ? state.contextTokens : 0,
        window: state !== undefined ? state.window : 0,
        wearOf: (key) => (state && state.wear !== undefined && typeof state.wear[key] === 'number' ? state.wear[key] : 0),
      }
    }

    // ------------------------------------------------------------------ parts

    /** Skin switch control. */
    function SkinSwitch(props) {
      const { t, skin, onPick } = props
      const glyph = (name) => {
        if (name === 'pulse') {
          return h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.1, strokeLinecap: 'round' },
            h('circle', { cx: 6, cy: 6, r: 2 }),
            h('path', { d: 'M6 .9v1.6M6 9.5v1.6M.9 6h1.6M9.5 6h1.6' }))
        }
        if (name === 'orbit') {
          return h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.1 },
            h('circle', { cx: 6, cy: 6, r: 1.6 }),
            h('circle', { cx: 6, cy: 1.7, r: 1, fill: 'currentColor', stroke: 'none' }),
            h('circle', { cx: 6, cy: 10.3, r: 1, fill: 'currentColor', stroke: 'none' }),
            h('circle', { cx: 1.7, cy: 6, r: 1, fill: 'currentColor', stroke: 'none' }),
            h('circle', { cx: 10.3, cy: 6, r: 1, fill: 'currentColor', stroke: 'none' }))
        }
        if (name === 'lanes') {
          return h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.1, strokeLinecap: 'round' },
            h('path', { d: 'M2 3h8M2 6h5.5M2 9h8' }))
        }
        return h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.1 },
          h('rect', { x: 1.7, y: 1.7, width: 3.4, height: 3.4, rx: 1 }),
          h('rect', { x: 6.9, y: 1.7, width: 3.4, height: 3.4, rx: 1 }),
          h('rect', { x: 1.7, y: 6.9, width: 3.4, height: 3.4, rx: 1 }),
          h('rect', { x: 6.9, y: 6.9, width: 3.4, height: 3.4, rx: 1 }))
      }
      return h('div', { className: 'am-skins', role: 'group', 'aria-label': t('skin.label') },
        SKINS.map((name) => h('button', {
          key: name,
          type: 'button',
          className: 'am-skin',
          'data-on': skin === name ? 'true' : undefined,
          title: t(`skin.${name}`),
          'aria-label': t(`skin.${name}`),
          'aria-pressed': skin === name,
          onClick: () => onPick(name),
        }, glyph(name))))
    }

    /**
     * A comet of dots that flies along a straight line: the leading dot bright,
     * two more behind it, all fading as they land.
     */
    function Pulse(props) {
      const { from, to, error, once, tint } = props
      const path = `M ${n1(from[0])} ${n1(from[1])} L ${n1(to[0])} ${n1(to[1])}`
      const dots = once ? [0] : [0, 1, 2]
      return h('g', null, dots.map((k) => h('circle', {
        key: k,
        className: 'am-pulse',
        r: once ? 2.4 : 3.4 - k * 0.9,
        opacity: 0,
        'data-error': error ? 'true' : undefined,
        style: !error && tint !== undefined ? { fill: tint } : undefined,
      }, [
        h('animateMotion', {
          key: 'm',
          path,
          dur: '0.8s',
          begin: once ? '0s' : `${k * 0.045}s`,
          repeatCount: once ? '1' : 'indefinite',
          fill: once ? 'freeze' : undefined,
        }),
        h('animate', {
          key: 'o',
          attributeName: 'opacity',
          values: once ? '1;0' : '1;1;0',
          keyTimes: once ? '0;1' : '0;0.82;1',
          dur: '0.8s',
          begin: once ? '0s' : `${k * 0.045}s`,
          repeatCount: once ? '1' : 'indefinite',
          fill: once ? 'freeze' : undefined,
        }),
      ])))
    }

    /**
     * Pulse: a luminous core with a ring of stations. The core breathes while
     * the session runs, light arcs sweep it in proportion to live activity and
     * the road the session took glows along the ring. Everything the drawing
     * needs is already in the projection model, so no extra Host state.
     */
    function PulseStage(props) {
      const { model, t, now } = props
      const W = 460
      const H = 400
      const cx = 230
      const cy = 192
      const R = 158
      const node = 21
      const core = 47
      const tokens = model.context
      const pct = model.window > 0 ? Math.min(1, tokens / model.window) : 0
      const level = pct >= 0.9 ? 'hot' : pct >= 0.7 ? 'warn' : 'ok'
      const coreLabel = model.window > 0 ? `${Math.round(pct * 100)}%` : fmtK(tokens)

      const geom = STATIONS.map((key, index) => {
        const deg = -90 + index * 40
        const rad = (deg * Math.PI) / 180
        const cos = Math.cos(rad)
        const sin = Math.sin(rad)
        return {
          key, index, deg, cos, sin,
          x: cx + R * cos,
          y: cy + R * sin,
          edgeX: cx + (R - node) * cos,
          edgeY: cy + (R - node) * sin,
          hubX: cx + (core + 8) * cos,
          hubY: cy + (core + 8) * sin,
        }
      })

      const stations = geom.map((geo) => {
        const entry = model.stats.get(geo.key)
        const running = entry !== undefined && entry.running > 0
        const recent = model.recentOf(geo.key)
        const error = recent !== undefined && recent.ok === false
        return {
          geo, entry, running, recent, error,
          lit: running || recent !== undefined,
          elapsed: running && entry.since > 0 ? now - entry.since : 0,
          wear: Math.min(1, Math.log2(1 + model.wearOf(geo.key)) / 7),
        }
      })
      const live = stations.filter((item) => item.running).length

      const parts = []
      // a soft field behind the drawing
      parts.push(h('circle', { key: 'field', className: 'am-ps-field', cx, cy, r: R + 26 }))
      // the ring the stations sit on, and a fainter one inside it
      parts.push(h('circle', { key: 'orbit', className: 'am-ps-orbit', cx, cy, r: R }))
      parts.push(h('circle', { key: 'orbit-in', className: 'am-ps-orbit am-ps-orbit-in', cx, cy, r: R * 0.62 }))

      // the road the session took: a lit arc from station to station along the ring
      if (model.trail !== undefined && model.trail.length > 1) {
        const at = new Map(geom.map((geo) => [geo.key, geo]))
        let d = ''
        let prev
        for (const key of model.trail) {
          const geo = at.get(key)
          if (geo === undefined) continue
          if (prev === undefined) d = `M${n1(geo.x)} ${n1(geo.y)}`
          else {
            let delta = geo.index - prev.index
            if (delta > 4.5) delta -= 9
            if (delta < -4.5) delta += 9
            if (Math.abs(delta) > 2) d += ` M${n1(geo.x)} ${n1(geo.y)}`
            else d += ` A${R} ${R} 0 0 ${delta > 0 ? 1 : 0} ${n1(geo.x)} ${n1(geo.y)}`
          }
          prev = geo
        }
        if (d !== '') {
          parts.push(h('path', { key: 'trail', className: 'am-ps-trail', d }))
          parts.push(h('circle', { key: 'trail-dot', className: 'am-ps-trail-dot', r: 2.6 },
            h('animateMotion', { key: 'm', path: d, dur: '6s', repeatCount: 'indefinite' })))
        }
      }

      // spokes, lit ones tinted
      for (const item of stations) {
        const { geo } = item
        parts.push(h('line', {
          key: `spoke-${geo.key}`,
          className: 'am-ps-spoke',
          x1: n1(geo.hubX), y1: n1(geo.hubY),
          x2: n1(geo.edgeX), y2: n1(geo.edgeY),
          strokeWidth: n1(1 + 1.6 * item.wear),
          'data-lit': item.lit ? 'true' : undefined,
          style: item.lit ? { stroke: tintOf(geo.key) } : undefined,
        }))
      }

      // pulses in flight
      for (const item of stations) {
        const { geo } = item
        if (item.running) {
          parts.push(h(Pulse, {
            key: `pulse-${geo.key}`,
            from: [geo.hubX, geo.hubY],
            to: [geo.edgeX, geo.edgeY],
            error: item.error,
            tint: tintOf(geo.key),
          }))
        } else if (item.recent !== undefined && now - item.recent.t1 < PULSE_MS * 2.2) {
          parts.push(h(Pulse, {
            key: `return-${geo.key}`,
            from: [geo.edgeX, geo.edgeY],
            to: [geo.hubX, geo.hubY],
            once: true,
            tint: item.recent.ok === false ? undefined : tintOf(geo.key),
          }))
        }
        if (item.recent !== undefined && now - item.recent.t1 < 620) {
          parts.push(h('circle', {
            key: `ripple-${geo.key}-${item.recent.id}`,
            className: 'am-ripple',
            cx: geo.x, cy: geo.y, r: node,
            style: { stroke: item.recent.ok === false ? 'var(--am-error)' : tintOf(geo.key) },
          }, [
            h('animate', { key: 'r', attributeName: 'r', values: `${node};${node + 18}`, dur: '0.62s', fill: 'freeze' }),
            h('animate', { key: 'o', attributeName: 'opacity', values: '0.55;0', dur: '0.62s', fill: 'freeze' }),
          ]))
        }
      }

      // the core: a light disc, a progress arc, and sweeping arcs while running
      parts.push(h('circle', { key: 'core-glow', className: 'am-ps-core-glow', cx, cy, r: core + 14 }))
      parts.push(h('circle', { key: 'core-disc', className: 'am-ps-core', cx, cy, r: core }))
      parts.push(h('circle', { key: 'core-track', className: 'am-ps-core-track', cx, cy, r: core + 9 }))
      parts.push(h('circle', { key: 'core-lane', className: 'am-ps-core-lane', cx, cy, r: core + 22 }))
      if (pct > 0) {
        parts.push(h('path', {
          key: 'core-arc', className: 'am-ps-core-arc', 'data-level': level,
          d: arcPath(cx, cy, core + 9, -90, -90 + 359.99 * pct),
        }))
      }
      if (model.running) {
        const arcs = Math.max(1, Math.min(3, live + 1))
        for (let i = 0; i < arcs; i += 1) {
          parts.push(h('path', {
            key: `sweep-${i}`,
            className: 'am-ps-sweep',
            d: arcPath(cx, cy, core + 22, 0, 52),
          }, h('animateTransform', {
            key: 'rot',
            attributeName: 'transform',
            type: 'rotate',
            from: `0 ${cx} ${cy}`,
            to: `360 ${cx} ${cy}`,
            dur: `${5 + i * 2.5}s`,
            begin: `${-i * 1.7}s`,
            repeatCount: 'indefinite',
          })))
        }
      }
      if (model.lastUserAt > 0 && now - model.lastUserAt < 950) {
        parts.push(h('circle', {
          key: `user-ring-${model.lastUserAt}`,
          className: 'am-user-ring', cx, cy, r: core + 9,
        }, [
          h('animate', { key: 'r', attributeName: 'r', values: `${core + 9};${R - 8}`, dur: '0.95s', fill: 'freeze' }),
          h('animate', { key: 'o', attributeName: 'opacity', values: '0.5;0', dur: '0.95s', fill: 'freeze' }),
        ]))
      }
      parts.push(h('text', { key: 'core-value', className: 'am-ps-core-value', x: cx, y: cy + 2, textAnchor: 'middle' }, coreLabel))
      parts.push(h('text', { key: 'core-unit', className: 'am-ps-core-unit', x: cx, y: cy + 19, textAnchor: 'middle' }, t('ctx')))

      // stations
      for (const item of stations) {
        const { geo, entry } = item
        if (item.running) {
          parts.push(h('circle', {
            key: `halo-${geo.key}`, className: 'am-ps-halo', cx: geo.x, cy: geo.y, r: node + 9,
            style: { fill: `color-mix(in srgb, ${tintOf(geo.key)} 18%, transparent)` },
          }))
          parts.push(h('circle', {
            key: `beat-${geo.key}`, className: 'am-ps-beat', cx: geo.x, cy: geo.y, r: node,
            style: { stroke: tintOf(geo.key) },
          }, [
            h('animate', { key: 'r', attributeName: 'r', values: `${node};${node + 14}`, dur: '1.5s', repeatCount: 'indefinite' }),
            h('animate', { key: 'o', attributeName: 'opacity', values: '0.8;0', dur: '1.5s', repeatCount: 'indefinite' }),
          ]))
        }
        if (item.elapsed > 0) {
          parts.push(h('circle', {
            key: `hand-${geo.key}`, className: 'am-ps-hand', cx: geo.x, cy: geo.y, r: node + 4,
            fill: 'none', pathLength: 1, strokeDasharray: '1 1', strokeDashoffset: 1,
            transform: `rotate(-90 ${geo.x} ${geo.y})`,
            style: { stroke: tintOf(geo.key) },
          }, h('animate', {
            key: 'hand',
            attributeName: 'stroke-dashoffset', values: '1;0',
            begin: `${(-(item.elapsed % 60000) / 1000).toFixed(3)}s`,
            dur: '60s', repeatCount: 'indefinite',
          })))
        }
        parts.push(h('circle', {
          key: `disc-${geo.key}`, className: 'am-ps-node', cx: geo.x, cy: geo.y, r: node,
          'data-lit': item.lit ? 'true' : undefined,
          style: item.lit ? { stroke: tintOf(geo.key) } : undefined,
        }))
        parts.push(h('g', {
          key: `icon-${geo.key}`,
          className: 'am-ps-glyph',
          'data-lit': item.lit ? 'true' : undefined,
          transform: `translate(${n1(geo.x - 12)} ${n1(geo.y - 12)})`,
          style: item.lit ? { stroke: tintOf(geo.key) } : undefined,
        }, (ICONS[geo.key] || []).map((shape, i) => shape[0] === 'path'
          ? h('path', { key: i, d: shape[1] })
          : h('circle', { key: i, cx: shape[1], cy: shape[2], r: shape[3] }))))
        const count = entry !== undefined && entry.calls > 0 ? String(entry.calls) : ''
        parts.push(h('text', {
          key: `name-${geo.key}`, className: 'am-ps-name', x: n1(geo.x), y: n1(geo.y + node + 15),
          textAnchor: 'middle', 'data-lit': item.lit ? 'true' : undefined,
        }, t(`stations.${geo.key}`)))
        if (count !== '') {
          parts.push(h('text', {
            key: `count-${geo.key}`, className: 'am-ps-count', x: n1(geo.x), y: n1(geo.y + node + 28),
            textAnchor: 'middle', 'data-lit': item.lit ? 'true' : undefined,
          }, count))
        }
        if (entry !== undefined && entry.running > 1) {
          parts.push(h('g', { key: `conc-${geo.key}` }, [
            h('circle', { key: 'b', className: 'am-corner', cx: geo.x + node * 0.74, cy: geo.y - node * 0.74, r: 8 }),
            h('text', {
              key: 't', className: 'am-corner-label', x: geo.x + node * 0.74, y: geo.y - node * 0.74 + 3.2,
              textAnchor: 'middle',
            }, `×${entry.running}`),
          ]))
        }
        if (entry !== undefined && entry.errors > 0) {
          parts.push(h('g', { key: `fault-${geo.key}` }, [
            h('circle', { key: 'b', className: 'am-corner-fault', cx: geo.x - node * 0.74, cy: geo.y - node * 0.74, r: 7.5 }),
            h('text', {
              key: 't', className: 'am-corner-fault-label', x: geo.x - node * 0.74, y: geo.y - node * 0.74 + 3,
              textAnchor: 'middle',
            }, String(entry.errors)),
          ]))
        }
      }

      return h('svg', { className: 'am-svg', viewBox: `0 0 ${W} ${H}`, role: 'img' }, parts)
    }

    /** Orbit: nine stations on a ring around the context core. */
    /**
     * The turn as a graph, not a list. Each station gets ONE node, however many
     * times the turn comes back to it; revisiting a node draws a return edge
     * instead of another box. A node's counter, tool list and time accumulate
     * over every visit, so the chart answers "who is involved and how do they
     * hand off to each other" rather than "what happened in order".
     */
    function flowSteps(model) {
      const nodes = []
      const index = new Map()
      const edges = []
      const add = (step) => {
        const at = index.get(step.key)
        if (at === undefined) {
          index.set(step.key, nodes.length)
          nodes.push({ ...step, count: 1, names: [step.name], ms: step.ms })
          return
        }
        const node = nodes[at]
        node.count += 1
        node.names.push(step.name)
        if (step.hint !== undefined) node.hint = step.hint
        node.ms += step.ms
        node.state = step.state === 'active' || node.state === 'active'
          ? 'active'
          : step.state === 'failed' || node.state === 'failed' ? 'failed' : 'done'
        if (step.t1 !== undefined) node.t1 = step.t1
        if (step.t0 !== undefined && step.t0 < node.t0) node.t0 = step.t0
      }
      for (const row of model.turnRows || []) {
        const running = row.t1 === undefined
        const state = running ? 'active' : row.ok === false ? 'failed' : 'done'
        const ms = row.t1 !== undefined && row.t0 !== undefined ? row.t1 - row.t0 : 0
        if (row.k === 'user') add({ key: 'you', name: row.n, hint: row.a, state: 'done', t0: row.t0, t1: row.t0, ms: 0 })
        else if (row.k === 'call') {
          add({
            key: typeof row.s === 'string' ? row.s : 'tools',
            name: row.n, hint: row.a, state, t0: row.t0, t1: row.t1, ms,
          })
        } else if (row.k === 'model') add({ key: 'model', name: 'model', state, t0: row.t0, t1: row.t1, ms })
        else if (row.k === 'sub') add({ key: 'agents', name: row.n, hint: row.a, state, t0: row.t0, t1: row.t1, ms })
        else if (row.k === 'compact') add({ key: 'compact', name: 'compact', state, t0: row.t0, t1: row.t1, ms })
      }
      // the prompt belongs at the head, whatever order the log wrote it in
      const userAt = nodes.findIndex((node) => node.key === 'you')
      if (userAt > 0) nodes.unshift(nodes.splice(userAt, 1)[0])
      const at = new Map(nodes.map((node, i) => [node.key, i]))
      let previous = -1
      for (const row of model.turnRows || []) {
        const key = row.k === 'user' ? 'you'
          : row.k === 'model' ? 'model'
            : row.k === 'compact' ? 'compact'
              : row.k === 'call' || row.k === 'sub'
                ? (typeof row.s === 'string' ? row.s : row.k === 'sub' ? 'agents' : 'tools')
                : undefined
        if (key === undefined || !at.has(key)) continue
        const here = at.get(key)
        if (previous >= 0 && here !== previous) {
          const last = edges[edges.length - 1]
          if (last !== undefined && last.from === previous && last.to === here) last.count += 1
          else edges.push({ from: previous, to: here, count: 1 })
        }
        previous = here
      }
      for (let i = 0; i < nodes.length; i += 1) nodes[i].index = i
      return { nodes, edges, at }
    }

    /** @returns the box heading of one flow step. */
    function stepLabel(step, t) {
      if (step.key === 'model') return t('row.model')
      if (step.key === 'compact') return t('row.compact')
      return t(`stations.${step.key}`)
    }

    /** @returns what the box actually did: the tool names and the last argument. */
    function stepDetail(step) {
      const names = (step.names || []).filter((name) => typeof name === 'string' && name !== '' && name !== 'model')
      const unique = [...new Set(names)]
      let tools = unique.slice(0, 2).join(' · ')
      if (unique.length > 2) tools += ` +${unique.length - 2}`
      const hint = typeof step.hint === 'string' && step.hint !== '' ? step.hint : ''
      if (tools === '') return hint
      return hint !== '' ? `${tools} · ${hint}` : tools
    }

    /** @returns the box footnote of one flow step. */
    function stepMeta(step, now, t) {
      if (step.state === 'active') {
        const ms = step.t0 > 0 ? now - step.t0 : 0
        return ms > 0 ? fmtMs(ms) : t('live')
      }
      const label = step.ms > 0 ? fmtMs(step.ms) : ''
      const failed = step.state === 'failed' ? ' ✕' : ''
      return `${label}${failed}`.trim()
    }

    /**
     * The turn as a flow chart. Every step of the turn is drawn, in order, and
     * the boxes wrap onto as many rows as they need; a numbered chip on each box
     * plus the arrows inside a row and the return arrow at a row break make the
     * reading order unambiguous.
     */
    /**
     * One box per thing, not one per step. The model sits in the middle, the
     * stations it talked to are arranged around it in first-use order, and a
     * wire is drawn for every hand-off — going back to a station reuses its box
     * and thickens the wire instead of adding a duplicate. The wire that was
     * used last is lit, so the chart shows where the turn is right now.
     */
    function FlowStrip(props) {
      const { model, t, now } = props
      const graph = flowSteps(model)
      const nodes = graph.nodes
      const host = useRef(null)
      const [width, setWidth] = useState(0)

      useEffect(() => {
        const element = host.current
        if (element === null || typeof ResizeObserver === 'undefined') return undefined
        const measure = () => {
          // clientWidth includes the pane's padding, but absolutely positioned
          // boxes are laid out against the content box — use that, or the chart
          // is drawn wider than the space it actually has.
          const style = window.getComputedStyle(element)
          const horizontal = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
          setWidth(element.clientWidth - horizontal)
        }
        const observer = new ResizeObserver(measure)
        observer.observe(element)
        measure()
        return () => observer.disconnect()
      }, [])

      if (nodes.length === 0) return null

      // ---- layout: the model hub in the centre, stations in two side columns,
      // the prompt as a card across the top. Column widths fit the pane.
      const stations = nodes.filter((node) => node.key !== 'model' && node.key !== 'you')
      const hasModel = nodes.some((node) => node.key === 'model')
      const left = stations.filter((_, i) => i % 2 === 0)
      const right = stations.filter((_, i) => i % 2 === 1)
      const rows = Math.max(left.length, right.length, 1)
      const pad = 14
      const boxH = 60
      const gapY = 30
      const inner = Math.max(240, width - pad * 2)
      // three columns only pay off when there is room for them; below that the
      // stations stack under the model and the wires simply run vertically
      const stacked = inner < 460
      const hubW = stacked ? Math.min(220, inner) : Math.min(150, Math.max(110, Math.floor(inner * 0.26)))
      const sideW = stacked ? Math.min(220, inner) : Math.floor((inner - hubW - 56) / 2)
      const place = new Map()
      let top = pad
      if (nodes.some((node) => node.key === 'you')) {
        place.set('you', { x: pad, y: top, w: inner, h: boxH })
        top += boxH + 34
      }
      if (stacked) {
        // the model sits at the centre line of its own column and stations are
        // laid out beneath it, so calls and replies are short vertical hops
        const columnX = pad + (inner - sideW) / 2
        let y = top
        if (hasModel) {
          place.set('model', { x: pad + (inner - hubW) / 2, y, w: hubW, h: boxH })
          y += boxH + gapY
        }
        stations.forEach((node) => {
          place.set(node.key, { x: columnX, y, w: sideW, h: boxH })
          y += boxH + gapY
        })
      } else {
        left.forEach((node, i) => place.set(node.key, { x: pad, y: top + i * (boxH + gapY), w: sideW, h: boxH }))
        right.forEach((node, i) => place.set(node.key, {
          x: pad + inner - sideW, y: top + i * (boxH + gapY), w: sideW, h: boxH,
        }))
        if (hasModel) {
          place.set('model', {
            x: pad + (inner - hubW) / 2,
            y: top + (rows - 1) * (boxH + gapY) / 2,
            w: hubW,
            h: boxH,
          })
        }
      }
      const height = stacked
        ? top + (stations.length + (hasModel ? 1 : 0)) * (boxH + gapY) + pad
        : top + rows * (boxH + gapY) + pad
      const port = (key, side) => {
        const b = place.get(key)
        if (side === 'left') return { x: b.x, y: b.y + b.h / 2 }
        if (side === 'right') return { x: b.x + b.w, y: b.y + b.h / 2 }
        if (side === 'top') return { x: b.x + b.w / 2, y: b.y }
        return { x: b.x + b.w / 2, y: b.y + b.h }
      }
      const last = graph.edges[graph.edges.length - 1]

      // every wire runs through the model: a station never talks to another
      // station directly, so a hop A→B is drawn as A→model and model→B. That
      // keeps every wire inside the hub's column and makes the flow readable.
      const legs = []
      for (const edge of graph.edges) {
        const from = nodes[edge.from].key
        const to = nodes[edge.to].key
        if (!place.has(from) || !place.has(to)) continue
        if (from === 'you' && to !== 'model' && hasModel) continue
        if (from !== 'model' && to !== 'model' && hasModel) {
          legs.push({ from, to: 'model', count: edge.count, part: 'in' })
          legs.push({ from: 'model', to, count: edge.count, part: 'out' })
        } else {
          legs.push({ from, to, count: edge.count, part: 'direct' })
        }
      }
      // a hand-off to the model happens when its result arrives, so that wire
      // is dashed: it is a reply, not a new instruction
      // one wire per pair: repeated trips between the same two nodes thicken
      // the line and add a count, instead of stacking identical curves
      const merged = new Map()
      for (const leg of legs) {
        const id = `${leg.from}>${leg.to}`
        const seen = merged.get(id)
        if (seen === undefined) {
          merged.set(id, { ...leg })
        } else {
          seen.count += leg.count
        }
      }
      const lastLeg = legs[legs.length - 1]
      const wires = [...merged.values()].map((leg, i) => {
        const { from, to } = leg
        const isLast = lastLeg !== undefined && leg.from === lastLeg.from && leg.to === lastLeg.to
        // a station's outgoing call carries its own colour, like on the map
        const tint = from === 'model' ? tintOf(to) : tintOf(from)
        const dashed = to === 'model' && from !== 'you'
        const dir = port(to, 'left').x >= port(from, 'left').x ? 1 : -1
        let a
        let b
        let d
        if (stacked) {
          // a vertical bus on each side: the model's calls leave on the right
          // and replies come home on the left. No diagonals, no crossings.
          const fromB = place.get(from)
          const toB = place.get(to)
          const fromModel = from === 'model'
          const busX = fromModel
            ? Math.min(pad + inner - 8, Math.max(...[...place.values()].map((box) => box.x + box.w)) + 16)
            : Math.max(pad + 4, Math.min(...[...place.values()].map((box) => box.x)) - 16)
          a = from === 'you'
            ? port(from, 'bottom')
            : { x: fromB.x + (fromModel ? fromB.w : 0), y: fromB.y + fromB.h / 2 }
          b = to === 'you'
            ? port(to, 'top')
            : { x: toB.x + (fromModel ? 0 : toB.w), y: toB.y + toB.h / 2 }
          if (from === 'you' || to === 'you') {
            d = `M${a.x} ${a.y} L${b.x} ${b.y}`
          } else {
            d = `M${a.x} ${a.y} L${busX} ${a.y} L${busX} ${b.y} L${b.x} ${b.y}`
          }
        } else if (from === 'you' || to === 'you') {
          a = port(from, from === 'you' ? 'bottom' : dir > 0 ? 'right' : 'left')
          b = port(to, to === 'you' ? 'top' : dir > 0 ? 'left' : 'right')
          d = `M${a.x} ${a.y} L${b.x} ${b.y}`
        } else {
          a = port(from, dir > 0 ? 'right' : 'left')
          b = port(to, dir > 0 ? 'left' : 'right')
          const bend = Math.max(18, Math.abs(b.x - a.x) * 0.5)
          // fan the two directions apart so a call and its reply are two wires
          const lift = from === 'model' ? -6 : 6
          const ay = a.y + lift
          const by = b.y + lift
          d = `M${a.x} ${ay} C${a.x + bend * dir} ${ay}, ${b.x - bend * dir} ${by}, ${b.x} ${by}`
        }
        const label = leg.count > 1 ? h('text', {
          key: `c${i}`,
          className: 'am-flow-edge-count',
          x: stacked ? (from === 'model' ? Math.min(a.x, b.x) + 20 : Math.max(a.x, b.x) - 20) : (a.x + b.x) / 2,
          y: (a.y + b.y) / 2 + (from === 'model' ? -10 : 14),
          style: { fill: tint },
        }, `×${leg.count}`) : null
        const path = h('path', {
          key: 'p',
          className: 'am-flow-edge',
          d,
          'data-live': isLast ? 'true' : undefined,
          'data-reply': dashed ? 'true' : undefined,
          style: {
            strokeWidth: Math.min(2.6, 1.3 + Math.log2(leg.count + 1) * 0.45),
            stroke: tint,
          },
          markerEnd: `url(#am-flow-arrow-${tint.slice(1)})`,
        })
        return { tint, node: h('g', { key: `e${i}` }, [path, label]) }
      })

      const boxes = nodes.map((node) => {
        const b = place.get(node.key)
        if (b === undefined) return null
        return h('div', {
          key: node.key,
          className: 'am-flow-step',
          'data-state': node.state,
          'data-index': node.index,
          'data-current': last !== undefined && nodes[last.to].key === node.key ? 'true' : undefined,
          style: {
            position: 'absolute', left: b.x, top: b.y, width: b.w, minHeight: b.h,
            '--am-node': node.key === 'model' || node.key === 'you' ? 'var(--am-accent)' : tintOf(node.key),
          },
          title: node.hint !== undefined ? String(node.hint) : undefined,
        }, [
          h('span', { key: 'rail', className: 'am-flow-rail' }),
          h('span', { key: 'l', className: 'am-flow-label' }, [
            stepLabel(node, t),
            node.count > 1 ? h('span', { key: 'c', className: 'am-flow-count' }, `×${node.count}`) : null,
          ]),
          h('span', { key: 'd', className: 'am-flow-detail' }, stepDetail(node)),
          h('span', { key: 'm', className: 'am-flow-meta' }, stepMeta(node, now, t)),
        ])
      })

      return h('div', { className: 'am-flow', ref: host },
        h('div', { className: 'am-flow-canvas', style: { height } }, [
          h('svg', { key: 'wires', className: 'am-flow-wires', width: '100%', height }, [
            h('defs', { key: 'd' }, ['default', ...new Set(wires.map((wire) => wire.tint))].map((tint) => h('marker', {
              key: tint,
              id: `am-flow-arrow-${tint === 'default' ? 'default' : tint.slice(1)}`,
              viewBox: '0 0 8 8',
              refX: 6.5,
              refY: 4,
              markerWidth: 7,
              markerHeight: 7,
              markerUnits: 'userSpaceOnUse',
              orient: 'auto-start-reverse',
            }, h('path', {
              d: 'M0 0 L8 4 L0 8 z',
              className: 'am-flow-arrow',
              style: { color: tint === 'default' ? 'color-mix(in srgb, var(--am-ink) 65%, transparent)' : tint },
            })))),
            ...wires.map((wire) => wire.node),
          ]),
          ...boxes,
        ]))
    }

    const STAGE = { pulse: PulseStage }

    /** One feed row (or the turn divider above a run of rows). */
    function FeedRow(props) {
      const { row, t, now } = props
      if (row.k === 'turn') {
        return h('div', { className: 'am-turn' }, `${t('row.turn')} ${row.n}`)
      }
      const isUser = row.k === 'user'
      const failed = row.ok === false
      const running = !isUser && row.t1 === undefined
      const state = failed ? 'failed' : running ? 'running' : 'done'
      const glyph = isUser ? '▸'
        : row.k === 'call' ? (running ? '●' : failed ? '✕' : '·')
          : row.k === 'model' ? '◆'
            : row.k === 'compact' ? '≈'
              : row.k === 'job' ? '⚙'
                : row.k === 'cmd' ? '›'
                  : row.k === 'sub' ? '◇'
                    : '·'
      const duration = row.t1 !== undefined
        ? fmtMs(row.t1 - row.t0)
        : running ? fmtMs(now - row.t0) : ''
      const note = row.k === 'call' && row.tok !== undefined ? `+${fmtK(row.tok)}` : ''
      const tail = failed && typeof row.e === 'string' && row.e.length > 0 ? row.e : duration
      return h('div', {
        className: 'am-row',
        'data-state': state,
        'data-kind': row.k === 'model' || row.k === 'compact' ? 'note' : undefined,
        title: row.a !== undefined ? String(row.a) : undefined,
      }, [
        h('span', { key: 'g', className: 'am-glyph-s' }, glyph),
        h('span', { key: 'b', style: { minWidth: 0 } }, [
          h('span', { key: 'n', className: 'am-name-row' }, labelOf(row, t)),
          row.a !== undefined && (row.k === 'call' || row.k === 'sub' || row.k === 'user')
            ? h('span', { key: 'h', className: 'am-hint' }, String(row.a))
            : null,
        ]),
        h('span', { key: 'r', className: 'am-right' }, note !== '' && state === 'done' ? `${tail} ${note}` : tail),
      ])
    }

    /** @returns the localized primary label of one row. */
    function labelOf(row, t) {
      switch (row.k) {
        case 'user': return t('row.you')
        case 'turn': return `${t('row.turn')} ${row.n}`
        case 'model': return row.n ? `${t('row.model')} ${row.n}` : t('row.model')
        case 'compact': return t('row.compact')
        case 'job': return `${t('row.job')} ${row.n ?? ''}`.trim()
        case 'cmd': return `${t('row.cmd')} ${row.n ?? ''}`.trim()
        case 'sub': return row.n ?? t('row.tool')
        default: return row.n ?? t('row.tool')
      }
    }

    /** The panel. */
    /** Keeps a rendering failure inside the panel, with its message visible. */
    class PanelBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error: error instanceof Error ? error : new Error(String(error)) }
      }

      componentDidCatch(error) {
        // eslint-disable-next-line no-console
        console.error('[dsh-agent-map]', error)
      }

      render() {
        const { error } = this.state
        if (error === null) return this.props.children
        return h('div', { className: 'am-root' }, h('div', { className: 'am-crash' }, [
          h('div', { key: 't', className: 'am-crash-title' }, 'Agent map failed to render'),
          h('div', { key: 'm', className: 'am-crash-msg' }, String(error && error.message ? error.message : error)),
        ]))
      }
    }

    function MapBody(props) {
      const { t, useTabInfo, useMap, refresh } = props
      const { tab } = useTabInfo()
      const state = useMap(tab.id, identity)
      const [skin, setSkin] = useState(loadSkin)
      const [page, setPage] = useState('map')
      const [motion, setMotion] = useState(true)
      const [now, setNow] = useState(() => Date.now())
      const feed = useRef(null)
      const rows = state && Array.isArray(state.rows) ? state.rows : []
      const rowCount = rows.length
      const asked = useRef(false)

      useEffect(() => {
        if (asked.current) return
        asked.current = true
        if (typeof refresh === 'function') refresh()
      }, [refresh])
      useEffect(() => {
        if (!motion) return undefined
        const timer = setInterval(() => setNow(Date.now()), 500)
        return () => clearInterval(timer)
      }, [motion])
      useEffect(() => {
        const element = feed.current
        if (element === null) return
        const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 72
        if (nearBottom || rowCount <= 1) element.scrollTop = element.scrollHeight
      }, [rowCount])
      useEffect(() => { saveSkin(skin) }, [skin])

      const model = useMemo(() => derive(state, now), [state, now])
      const Stage = STAGE[skin]
      const running = model.running

      const head = h('div', { key: 'head', className: 'am-head' }, [
        h('span', { key: 'status', className: 'am-status' }, [
          h('span', { key: 'dot', className: 'am-dot', 'data-on': running ? 'true' : undefined }),
          running ? t('live') : t('idle'),
        ]),
        model.model !== '' ? h('span', { key: 'model', className: 'am-model', title: model.model }, model.model) : null,
        model.jobs > 0 ? h('span', { key: 'jobs', className: 'am-badge', 'data-tone': 'warn' }, `⚙ ${model.jobs}`) : null,
        model.errors > 0 ? h('span', { key: 'errors', className: 'am-badge', 'data-tone': 'error' }, `✕ ${model.errors}`) : null,
        h('span', { key: 'tools', className: 'am-tools' }, [
          h('span', { key: 'pages', className: 'am-pages', role: 'group', 'aria-label': t('page.map') },
            ['map', 'flow'].map((name) => h('button', {
              key: name,
              type: 'button',
              className: 'am-page',
              'data-on': page === name ? 'true' : undefined,
              title: t(`page.${name}`),
              'aria-label': t(`page.${name}`),
              'aria-pressed': page === name,
              onClick: () => setPage(name),
            }, name === 'map'
              ? h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.1 },
                  h('circle', { cx: 6, cy: 6, r: 2 }),
                  h('path', { d: 'M6 .9v1.6M6 9.5v1.6M.9 6h1.6M9.5 6h1.6' }))
              : h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.1, strokeLinejoin: 'round' },
                  h('rect', { x: 0.8, y: 2.2, width: 3.2, height: 2.4, rx: 0.7 }),
                  h('rect', { x: 0.8, y: 7.4, width: 3.2, height: 2.4, rx: 0.7 }),
                  h('rect', { x: 7.6, y: 4.8, width: 3.2, height: 2.4, rx: 0.7 }),
                  h('path', { d: 'M4 3.4h1.6a2 2 0 0 1 2 2v1.2M4 8.6h1.6a2 2 0 0 0 2-2V6' }))))),
          h(SkinSwitch, { key: 'skins', t, skin, onPick: setSkin }),
          h('button', {
            key: 'motion',
            type: 'button',
            className: 'am-toggle',
            title: motion ? t('pause') : t('resume'),
            'aria-label': motion ? t('pause') : t('resume'),
            onClick: () => setMotion((value) => !value),
          }, motion ? '⏸' : '▶'),
        ]),
      ])

      const stage = h('div', { key: 'stage', className: 'am-stage', 'data-skin': skin },
        h(Stage, { model, t, now }))

      const latest = model.latestCall
      const nowLine = latest === undefined ? null : h('div', { key: 'now', className: 'am-now' }, [
        h('span', { key: 'd', className: 'am-now-dot' }),
        h('span', { key: 's', className: 'am-now-station' }, latest.s !== undefined ? t(`stations.${latest.s}`) : t('row.tool')),
        h('span', { key: 'x', className: 'am-now-text' }, latest.a !== undefined ? String(latest.a) : String(latest.n ?? '')),
        h('span', { key: 't', className: 'am-now-time' },
          latest.t1 !== undefined ? fmtMs(latest.t1 - latest.t0) : (now - latest.t0 > 0 ? fmtMs(now - latest.t0) : '')),
      ])

      const visible = rows.slice(-FEED_LIMIT)
      const body = visible.length === 0
        ? h('div', { key: 'feed', className: 'am-feed' }, h('div', { className: 'am-empty' }, [
          h('svg', { key: 'mark', className: 'am-empty-mark', width: 32, height: 32, viewBox: '0 0 34 34', fill: 'none', stroke: 'currentColor', strokeWidth: 1 },
            h('circle', { cx: 17, cy: 17, r: 5 }),
            h('circle', { cx: 17, cy: 4, r: 2 }),
            h('circle', { cx: 17, cy: 30, r: 2 }),
            h('circle', { cx: 4, cy: 17, r: 2 }),
            h('circle', { cx: 30, cy: 17, r: 2 })),
          h('div', { key: 'title', className: 'am-empty-title' }, t('empty')),
          h('div', { key: 'hint', className: 'am-empty-hint' }, t('empty.hint')),
        ]))
        : h('div', { key: 'feed', className: 'am-feed', ref: feed },
          visible.map((row) => h(FeedRow, { key: row.id, row, t, now })))

      const flow = h(FlowStrip, { key: 'flow', model, t, now })
      return h('div', { className: 'am-root', 'data-page': page },
        page === 'flow'
          ? [head, flow, nowLine]
          : [head, stage, nowLine, body])
    }

    /** Tab chip text. */
    function MapTitle(props) {
      return props.t('title')
    }

    /** Guide-page artwork. */
    function MapArtwork() {
      return h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }, [
        h('circle', { key: 'a', cx: 12, cy: 12, r: 2.4 }),
        h('circle', { key: 'b', cx: 12, cy: 3.4, r: 1.5 }),
        h('circle', { key: 'c', cx: 19.6, cy: 16, r: 1.5 }),
        h('circle', { key: 'd', cx: 4.4, cy: 16, r: 1.5 }),
        h('path', { key: 'e', d: 'M12 5v4.4M18.4 15.2 13.9 13M5.6 15.2 10.1 13' }),
      ])
    }

    function installStyles() {
      const existing = document.querySelector('style[data-plugin="dsh-agent-map"]')
      if (existing !== null) existing.remove()
      const element = document.createElement('style')
      element.setAttribute('data-plugin', 'dsh-agent-map')
      element.textContent = CSS
      document.head.appendChild(element)
      return () => { element.remove() }
    }

    // --------------------------------------------------------- session bridge

    const HUBS = new WeakMap()

    /** @returns an observable of one session's `agentMap` view. */
    function hubFor(ctx, sessionId) {
      let perContext = HUBS.get(ctx)
      if (perContext === undefined) {
        perContext = new Map()
        HUBS.set(ctx, perContext)
      }
      const cached = perContext.get(sessionId)
      if (cached !== undefined) return cached
      const read = () => {
        const binding = ctx.sessions.binding(sessionId)
        if (binding === undefined) return undefined
        return binding.session.projections.faceOf(MAP_KEY)
      }
      const hub = {
        getSnapshot: () => {
          const face = read()
          return face === undefined ? undefined : face.getSnapshot()
        },
        subscribe: (listener) => {
          let face = read()
          let stop = face === undefined ? () => {} : face.subscribe(listener)
          let disposed = false
          const timer = setTimeout(() => {
            if (disposed) return
            const next = read()
            if (next === undefined || next === face) return
            stop()
            face = next
            stop = next.subscribe(listener)
          }, 1200)
          return () => {
            disposed = true
            clearTimeout(timer)
            stop()
          }
        },
      }
      perContext.set(sessionId, hub)
      return hub
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'sidebarRightTabs'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, COPY), 'dsh-agent-map.copy')
        let bound = null
        const t = (key, params) => {
          if (bound === null) {
            try {
              bound = ctx.locale.bind(NS)
            } catch {
              bound = (name) => name
            }
          }
          return bound(key, params)
        }
        ctx.effect(() => installStyles(), 'dsh-agent-map.styles')
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: ID,
          kind: KIND,
          priority: 'builtin',
          title: () => t('title'),
          guide: [{
            id: 'open',
            order: 60,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
            icon: MapArtwork,
          }],
        }), 'dsh-agent-map.type')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: ID,
          locale: NS,
          inject: (sessionId) => ({
            keyedHooks: { map: () => hubFor(ctx, sessionId) },
            refresh: () => {
              try {
                const pending = ctx.sessions.refreshProjections(sessionId)
                if (pending !== undefined && typeof pending.catch === 'function') pending.catch(() => {})
              } catch {
                // The binding may not be retained yet; the next session event carries the frame.
              }
            },
          }),
        }, (props) => h(PanelBoundary, null, h(MapBody, props)))), 'dsh-agent-map.body')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: ID,
          locale: NS,
          inject: () => ({}),
        }, MapTitle)), 'dsh-agent-map.title')
      },
    }
  },
})
