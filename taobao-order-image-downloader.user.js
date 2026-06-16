// ==UserScript==
// @name         淘宝订单图片下载器
// @name:zh-CN   淘宝订单图片下载器
// @namespace    https://github.com/chapaofan/taobao-order-image-downloader
// @version      1.3.0
// @description  在「已买到的宝贝」页面上扫描当前列表，把商品主图原图一键下载下来，方便导入穿搭 app
// @author       Morrin
// @homepageURL  https://xaomao.cc
// @license      MIT
// @match        https://buyertrade.taobao.com/trade/itemlist/*
// @match        https://buyer.trade.taobao.com/trade/itemlist/*
// @match        https://trade.taobao.com/trade/itemlist/*
// @match        https://buyertrade.tmall.com/trade/itemlist/*
// @icon         https://www.taobao.com/favicon.ico
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      img.alicdn.com
// @connect      gw.alicdn.com
// @connect      g-search1.alicdn.com
// @connect      g-search2.alicdn.com
// @connect      g-search3.alicdn.com
// @connect      *.alicdn.com
// @connect      *.taobaocdn.com
// @run-at       document-idle
// @noframes
// ==/UserScript==

/* eslint-disable */
(function () {
    'use strict';

    // ---------- 配置 ----------
    const CFG_KEY = 'taobao_dl_cfg_v1';
    const DEFAULT_CFG = {
        subfolder: 'taobao-clothes',      // GM_download 的子目录
        namingPattern: '{idx}_{title}',   // 文件名模板，可用 {idx} {title} {orderId} {date}
        delayMs: 350,                     // 下载之间的延迟（ms），避免太快被风控
        minImgSide: 60,                   // 过滤掉边长小于该值的图标/小图
        stripSizeSuffix: true,            // 是否剥掉 _NNNxNNN 拿原图
    };
    const cfg = Object.assign({}, DEFAULT_CFG, safeJson(GM_getValue(CFG_KEY, '{}')));

    // ---------- 样式 ----------
    GM_addStyle(`
        #tb-dl-panel {
            position: fixed; right: 16px; bottom: 16px; z-index: 999999;
            width: 360px; max-height: 78vh; display: flex; flex-direction: column;
            font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
            background: #fff; border: 1px solid #e5e5e5; border-radius: 10px;
            box-shadow: 0 8px 32px rgba(0,0,0,.12); overflow: hidden; font-size: 13px; color: #333;
        }
        #tb-dl-panel.collapsed { max-height: 44px; }
        #tb-dl-header {
            background: linear-gradient(135deg, #ff6a00, #ff3c00); color: #fff;
            padding: 10px 12px; display: flex; align-items: center; justify-content: space-between;
            cursor: move; user-select: none;
        }
        #tb-dl-header .title { font-weight: 600; font-size: 13px; }
        #tb-dl-header .actions button {
            background: rgba(255,255,255,.18); color: #fff; border: 0; border-radius: 4px;
            padding: 3px 8px; margin-left: 4px; cursor: pointer; font-size: 12px;
        }
        #tb-dl-header .actions button:hover { background: rgba(255,255,255,.32); }

        #tb-dl-body { padding: 10px 12px; overflow-y: auto; flex: 1; }
        #tb-dl-toolbar { display: flex; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
        #tb-dl-toolbar button {
            background: #ff6a00; color: #fff; border: 0; border-radius: 4px;
            padding: 6px 10px; cursor: pointer; font-size: 12px;
        }
        #tb-dl-toolbar button.ghost { background: #f3f3f3; color: #444; }
        #tb-dl-toolbar button:disabled { background: #ccc; cursor: not-allowed; }

        #tb-dl-list { display: flex; flex-direction: column; gap: 6px; }
        .tb-dl-row {
            display: flex; align-items: center; gap: 8px; padding: 6px;
            border: 1px solid #eee; border-radius: 6px; background: #fafafa;
        }
        .tb-dl-row.done { background: #eef9ee; border-color: #c4e9c4; }
        .tb-dl-row.fail { background: #fdecec; border-color: #f3b8b8; }
        .tb-dl-row img { width: 42px; height: 42px; object-fit: cover; border-radius: 4px; background: #eee; }
        .tb-dl-row .meta { flex: 1; min-width: 0; }
        .tb-dl-row .meta .t { font-size: 12px; line-height: 1.3; color: #333;
            display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .tb-dl-row .meta .sub { font-size: 11px; color: #999; margin-top: 2px; }

        #tb-dl-progress { font-size: 12px; color: #666; margin-top: 8px; }
        #tb-dl-progress .bar { background: #eee; height: 6px; border-radius: 3px; overflow: hidden; margin-top: 4px; }
        #tb-dl-progress .bar > div { background: #ff6a00; height: 100%; width: 0; transition: width .2s; }

        #tb-dl-settings { padding: 8px; background: #fafafa; border-top: 1px solid #eee; font-size: 12px; }
        #tb-dl-settings label { display: flex; align-items: center; gap: 6px; margin: 4px 0; }
        #tb-dl-settings input[type="text"], #tb-dl-settings input[type="number"] {
            border: 1px solid #ddd; border-radius: 3px; padding: 3px 6px; flex: 1; min-width: 0; font-size: 12px;
        }
        .tb-dl-hint { color: #999; font-size: 11px; line-height: 1.4; margin-bottom: 6px; }
    `);

    // ---------- DOM ----------
    const panel = document.createElement('div');
    panel.id = 'tb-dl-panel';
    panel.innerHTML = `
        <div id="tb-dl-header">
            <span class="title">📦 淘宝订单图片下载器</span>
            <div class="actions">
                <button data-act="settings" title="设置">⚙</button>
                <button data-act="toggle" title="折叠">—</button>
            </div>
        </div>
        <div id="tb-dl-body">
            <div class="tb-dl-hint">先在淘宝页面用搜索/时间筛选好要的订单（或翻到你想下载的那页），再点「扫描本页」。</div>
            <div id="tb-dl-toolbar">
                <button data-act="scan">🔍 扫描本页</button>
                <button data-act="selectAll" class="ghost">全选</button>
                <button data-act="selectNone" class="ghost">全不选</button>
                <button data-act="download" disabled>⬇ 下载选中</button>
            </div>
            <div id="tb-dl-list"></div>
            <div id="tb-dl-progress" style="display:none;">
                <span class="text">准备中…</span>
                <div class="bar"><div></div></div>
            </div>
        </div>
        <div id="tb-dl-settings" style="display:none;">
            <label>子目录 <input type="text" data-cfg="subfolder" value="${escapeAttr(cfg.subfolder)}"></label>
            <label>命名模板 <input type="text" data-cfg="namingPattern" value="${escapeAttr(cfg.namingPattern)}"></label>
            <label>下载延迟(ms) <input type="number" data-cfg="delayMs" value="${cfg.delayMs}" min="0" step="50"></label>
            <label>最小图片边长(px) <input type="number" data-cfg="minImgSide" value="${cfg.minImgSide}" min="0" step="10"></label>
            <label><input type="checkbox" data-cfg="stripSizeSuffix" ${cfg.stripSizeSuffix ? 'checked' : ''}> 剥掉缩略尺寸后缀（拿原图）</label>
            <div class="tb-dl-hint">命名模板可用变量：{idx} {title} {orderId} {date}。文件保存在浏览器默认下载目录下的「子目录」中。</div>
        </div>
    `;
    document.body.appendChild(panel);

    makeDraggable(panel, panel.querySelector('#tb-dl-header'));

    let items = [];   // 扫描到的商品项

    panel.addEventListener('click', (e) => {
        const act = e.target.dataset.act;
        if (act === 'toggle') {
            panel.classList.toggle('collapsed');
            panel.querySelector('#tb-dl-body').style.display = panel.classList.contains('collapsed') ? 'none' : '';
            const s = panel.querySelector('#tb-dl-settings');
            if (panel.classList.contains('collapsed')) s.style.display = 'none';
        } else if (act === 'settings') {
            const s = panel.querySelector('#tb-dl-settings');
            s.style.display = s.style.display === 'none' ? '' : 'none';
        } else if (act === 'scan') {
            doScan();
        } else if (act === 'selectAll') {
            panel.querySelectorAll('.tb-dl-row input[type=checkbox]').forEach(cb => cb.checked = true);
            updateDownloadBtn();
        } else if (act === 'selectNone') {
            panel.querySelectorAll('.tb-dl-row input[type=checkbox]').forEach(cb => cb.checked = false);
            updateDownloadBtn();
        } else if (act === 'download') {
            doDownload();
        }
    });

    // 设置面板：实时保存
    panel.querySelector('#tb-dl-settings').addEventListener('change', () => {
        panel.querySelectorAll('#tb-dl-settings [data-cfg]').forEach(el => {
            const k = el.dataset.cfg;
            cfg[k] = el.type === 'checkbox' ? el.checked
                   : el.type === 'number' ? Number(el.value)
                   : el.value;
        });
        GM_setValue(CFG_KEY, JSON.stringify(cfg));
    });

    // ---------- 扫描 ----------
    async function doScan() {
        console.group('[taobao-dl] 扫描');
        runPageDiagnostic();
        const markers = findOrderMarkers();
        console.log(`找到订单号标记 ${markers.length} 个：`, markers.map(m => ({ orderId: m.orderId, via: m.via })));

        // 关键：检测虚拟列表 —— 如果有订单但没商品大图，先自动滚动一遍把商品行渲染出来
        const before = countLargeAlicdnImgs();
        if (markers.length > 0 && before === 0) {
            console.warn(`整页 0 张商品大图（疑似虚拟列表懒加载），自动滚动触发渲染…`);
            const prog = panel.querySelector('#tb-dl-progress');
            const progText = prog.querySelector('.text');
            const progBar = prog.querySelector('.bar > div');
            prog.style.display = '';
            progText.textContent = '正在滚动加载所有订单的商品图…';
            progBar.style.width = '0%';
            await autoLoadAll((done, total) => {
                progBar.style.width = (done / total * 100) + '%';
                progText.textContent = `加载中 ${done}/${total}`;
            });
            const after = countLargeAlicdnImgs();
            console.log(`滚动后商品大图数量：${before} → ${after}`);
            progText.textContent = `加载完成，共 ${after} 张商品图`;
            setTimeout(() => { prog.style.display = 'none'; }, 1500);
        }

        items = scanCurrentPage();
        console.log(`最终抓到商品 ${items.length} 个：`, items.map(i => ({ orderId: i.orderId, title: i.title, src: i.src })));
        if (items.length === 0 && markers.length > 0) {
            console.warn('找到了订单但抓不到主图。打印「大图清单」帮你定位商品图到底在哪：');
            dumpLargeImgInventory();
            console.warn('如果上面表格里有商品图、但 container 列不是 #shopOrderContainer_xxx，说明商品图在别的容器里，把表格截图给作者。');
        } else if (markers.length === 0) {
            console.warn('一个订单都没识别到。可能页面还没加载完，或者你不在「已买到的宝贝」列表页。');
        }
        console.groupEnd();
        renderList(items);
        updateDownloadBtn();
    }

    /** 统计整页 alicdn 大图（最短边 ≥60px）数量。 */
    function countLargeAlicdnImgs() {
        let c = 0;
        document.querySelectorAll('img').forEach(img => {
            const s = getImgSrc(img);
            if (!/alicdn|taobaocdn/i.test(s)) return;
            const r = img.getBoundingClientRect();
            const w = r.width || img.naturalWidth || 0;
            const h = r.height || img.naturalHeight || 0;
            if (Math.min(w, h) >= 60) c++;
        });
        return c;
    }

    /**
     * 自动滚动到「推荐位之前」为止，触发订单列表的虚拟渲染。
     * 不滚到最底是为了避免触发「猜你喜欢」推荐位的图片加载（污染结果 + 浪费流量）。
     */
    async function autoLoadAll(onProgress) {
        const scrollers = findScrollableContainers();
        console.log(`[taobao-dl] 找到 ${scrollers.length} 个可滚动容器`);

        const recommendY = getRecommendationTopY();
        if (recommendY !== Infinity) {
            console.log(`[taobao-dl] 检测到推荐位在 y=${Math.round(recommendY)}，滚动到此为止避免触发它`);
        }

        const PASSES = 2;
        for (let pass = 0; pass < PASSES; pass++) {
            for (const el of scrollers) {
                const total = el.scrollHeight;
                const view = el.clientHeight || window.innerHeight;
                // 滚动上限：min(总高度, 推荐位 y - 一屏缓冲)
                const limit = Math.min(total, recommendY === Infinity ? total : Math.max(view, recommendY - view));
                const step = Math.max(view * 0.5, 200);
                const origScroll = el.scrollTop;
                const steps = Math.ceil(limit / step);
                let i = 0;
                for (let pos = 0; pos < limit; pos += step) {
                    setScrollTop(el, pos);
                    await sleep(380);
                    i++;
                    if (onProgress) onProgress(i + pass * steps, steps * PASSES);
                }
                setScrollTop(el, limit);
                await sleep(700);
                if (pass === PASSES - 1) setScrollTop(el, origScroll);
                await sleep(200);
            }
        }
        await sleep(800);
    }

    /** 找页面上第一个「推荐位」widget 的 y 坐标（绝对位置），用来当滚动上限。 */
    function getRecommendationTopY() {
        let y = Infinity;
        // class 名命中
        document.querySelectorAll('[class*="recommend"], [class*="rcmd"], [class*="guess"], [class*="like"], [class*="suggest"]').forEach(el => {
            const r = el.getBoundingClientRect();
            const top = window.scrollY + r.top;
            if (top > 200 && top < y) y = top;
        });
        // 文本开头命中
        document.querySelectorAll('h1, h2, h3, h4, div, span').forEach(el => {
            if (el.children.length > 5) return; // 跳过大容器
            const t = (el.textContent || '').trim().slice(0, 20);
            if (/^(猜你喜欢|常买常逛|为你推荐|相似商品|最近浏览)/.test(t)) {
                const r = el.getBoundingClientRect();
                const top = window.scrollY + r.top;
                if (top > 200 && top < y) y = top;
            }
        });
        return y;
    }

    /** 列出页面上所有 alicdn 大图，并显示它们在哪些 ID/class 容器里。用来定位商品图到底在哪。 */
    function dumpLargeImgInventory() {
        const items = [];
        document.querySelectorAll('img').forEach(img => {
            const s = getImgSrc(img);
            if (!/alicdn|taobaocdn/i.test(s)) return;
            const r = img.getBoundingClientRect();
            const w = r.width || img.naturalWidth || 0;
            const h = r.height || img.naturalHeight || 0;
            if (Math.min(w, h) < 60) return;
            // 往上 5 层找有意义的 ID / class
            let p = img.parentElement;
            const tags = [];
            for (let i = 0; i < 6 && p; i++, p = p.parentElement) {
                if (p.id) { tags.push(`#${p.id}`); if (tags.length >= 3) break; continue; }
                const cls = (typeof p.className === 'string' ? p.className : '').split(/\s+/)
                    .find(c => /^(trade|biz|shop|order|item|goods|product|guess|recommend|rcmd)/i.test(c));
                if (cls) { tags.push(`.${cls}`); if (tags.length >= 3) break; }
            }
            items.push({
                src: s.replace(/^https?:/, '').slice(0, 70),
                size: `${Math.round(w)}x${Math.round(h)}`,
                container: tags.join(' < ') || '(无 ID/class)',
            });
        });
        console.log(`[taobao-dl] 大图清单 (${items.length} 张，前 20 个):`);
        if (console.table) console.table(items.slice(0, 20));
        else items.slice(0, 20).forEach(it => console.log(it));
        return items;
    }

    function setScrollTop(el, top) {
        if (el === document.scrollingElement || el === document.documentElement || el === document.body) {
            window.scrollTo({ top, behavior: 'auto' });
        } else {
            el.scrollTop = top;
        }
    }

    function findScrollableContainers() {
        const out = [];
        const win = document.scrollingElement || document.documentElement;
        if (win.scrollHeight > win.clientHeight + 50) out.push(win);
        // 找页面里其他真正可滚的 div
        document.querySelectorAll('div, main, section, article').forEach(el => {
            if (out.includes(el)) return;
            if (el.scrollHeight <= el.clientHeight + 100) return;
            const cs = getComputedStyle(el);
            const ov = cs.overflowY + ' ' + cs.overflow;
            if (/auto|scroll/.test(ov)) out.push(el);
        });
        return out;
    }

    /** 全页诊断：用来定位「商品图为什么没扫到」的根因。 */
    function runPageDiagnostic() {
        console.group('[taobao-dl] 全页诊断');
        // 1) <img> 维度
        const all = document.querySelectorAll('img');
        let alicdn = 0, large = 0, med = 0, hasNaturalNoRect = 0;
        const largeSamples = [], medSamples = [];
        all.forEach(img => {
            const s = getImgSrc(img);
            if (!/alicdn|taobaocdn/i.test(s)) return;
            alicdn++;
            const r = img.getBoundingClientRect();
            const rw = r.width, rh = r.height;
            const nw = img.naturalWidth || 0, nh = img.naturalHeight || 0;
            const w = rw || nw, h = rh || nh;
            const m = Math.min(w, h);
            if ((nw >= 60 || nh >= 60) && rw === 0 && rh === 0) hasNaturalNoRect++;
            if (m >= 60) { large++; if (largeSamples.length < 3) largeSamples.push({ src: s, rw, rh, nw, nh }); }
            else if (m >= 30) { med++; if (medSamples.length < 3) medSamples.push({ src: s, rw, rh, nw, nh }); }
        });
        console.log(`<img> 总数 ${all.length}，其中 alicdn ${alicdn}，大图(min≥60) ${large}，中图(30-60) ${med}，自然尺寸>=60 但布局尺寸=0 的 ${hasNaturalNoRect}`);
        if (largeSamples.length) console.log('大图样本:', largeSamples);
        if (medSamples.length) console.log('中图样本:', medSamples);

        // 2) ID 维度：找 bizOrder 之类的容器
        const bizEls = document.querySelectorAll('[id*="bizOrder"], [id*="BizOrder"], [id*="itemOrder"]');
        console.log(`bizOrder/itemOrder 容器数: ${bizEls.length}`,
            Array.from(bizEls).slice(0, 5).map(e => ({ id: e.id, imgs: e.querySelectorAll('img').length })));

        // 3) class 维度：找带 item / product 的容器
        const itemEls = document.querySelectorAll('[class*="ItemContainer"], [class*="itemRow"], [class*="Item__"], [class*="goodsItem"], [class*="productItem"]');
        console.log(`item-like 容器数: ${itemEls.length}`,
            Array.from(itemEls).slice(0, 5).map(e => ({ class: e.className.slice(0, 80), imgs: e.querySelectorAll('img').length })));

        // 4) CSS background-image：看是不是用背景图渲染的
        const bgSamples = [];
        document.querySelectorAll('div, span, a').forEach(el => {
            if (bgSamples.length >= 3) return;
            const bg = el.style && el.style.backgroundImage;
            if (bg && /alicdn|taobaocdn/i.test(bg)) bgSamples.push(bg);
        });
        console.log(`内联 background-image 含 alicdn 样本:`, bgSamples);
        console.groupEnd();
    }

    /**
     * 从当前页面 DOM 抓出商品列表。
     * 策略（按可靠性从高到低锚定）：
     *   1. 找页面上所有「订单号: XXXXXXXXXXXXX」文本标记 → 每条标记对应一个真订单
     *   2. 从标记出发向上找到「订单卡片」容器（含订单号 + 商品图 + 价格）
     *   3. 在该卡片里只挑「包在商品详情链接 (item.htm) 里的 alicdn 图片」当主图
     *   4. 显式排除推荐位（常买常逛、猜你喜欢、最近浏览）
     *   5. 标题优先取 a[title]（商品链接的 tooltip 就是商品名）
     *   这样可以避免把 [天猫T 标 / 直播按钮 / 申请售后图标 / 推荐位商品] 误当成订单。
     */
    /**
     * 抓当前页面所有订单的商品主图。
     * 关键锚点：「[交易快照]」链接 —— 每个 = 页面上一个商品，淘宝在订单列表里给每件商品都放了这个链接。
     * 从快照链接出发：
     *   1. 往上爬找同一行的商品缩略图（alicdn 域、最短边 ≥50px、非店铺标/图标）
     *   2. 同行里找带 title 的 <a>（淘宝商品链接的 title 就是商品名）
     *   3. 沿父链找最近的 shopOrderContainer_xxx 拿订单号
     */
    function scanCurrentPage() {
        const out = [];
        const seen = new Set();
        const stats = { snapLinks: 0, withImg: 0, withoutImg: 0, dup: 0 };

        const snapLinks = findSnapshotLinks();
        stats.snapLinks = snapLinks.length;
        console.log(`[taobao-dl] 找到 ${snapLinks.length} 个交易快照链接`);

        if (snapLinks.length === 0) {
            console.warn('[taobao-dl] 没找到「交易快照」链接。这个页面可能不在「我的订单」或者 DOM 还没加载完。');
            return out;
        }

        // 留给用户在控制台手动调试
        try { window.__taobaoDebug = { snapLinks, firstSnap: snapLinks[0] }; } catch {}

        snapLinks.forEach((snap, idx) => {
            let row = snap.parentElement;
            let img = null;
            let titleEl = null;

            for (let i = 0; i < 12 && row; i++, row = row.parentElement) {
                if (!img) {
                    const imgs = row.querySelectorAll('img');
                    for (const c of imgs) {
                        const s = getImgSrc(c);
                        if (!s || !/alicdn|taobaocdn/i.test(s)) continue;
                        const r = c.getBoundingClientRect();
                        const w = r.width || c.naturalWidth || 0;
                        const h = r.height || c.naturalHeight || 0;
                        if (Math.min(w, h) < 50) continue;
                        if (/\/(icon|logo|badge|sprite|tip[-_]|deco[-_]|emoji)/i.test(s)) continue;
                        // 排除 tps-WxH 这种小贴图（店铺标、徽章、运营图标都是这个命名）
                        if (/tps-\d+-\d+/i.test(s)) continue;
                        img = c;
                        break;
                    }
                }
                if (!titleEl) {
                    const ts = row.querySelectorAll('a[title]');
                    for (const t of ts) {
                        if (t === snap) continue;
                        const tt = (t.title || '').trim();
                        if (tt.length > 4 && !/^点此|^旺旺|^联系|^客服/.test(tt)) { titleEl = t; break; }
                    }
                }
                if (img && titleEl) break;
            }

            if (!img) { stats.withoutImg++; return; }
            stats.withImg++;

            const rawSrc = getImgSrc(img);
            const fullSrc = normalizeImageUrl(rawSrc);
            if (seen.has(fullSrc)) { stats.dup++; return; }
            seen.add(fullSrc);

            const title = ((titleEl && titleEl.title) || img.alt || '未命名').trim().replace(/\s+/g, ' ').slice(0, 80);

            let orderId = '';
            const shopAnc = snap.closest('[id^="shopOrderContainer_"]');
            if (shopAnc) orderId = shopAnc.id.replace(/^shopOrderContainer_/, '');
            if (!orderId) {
                const href = snap.getAttribute('href') || '';
                const m = href.match(/(?:bizOrderId|biz_order_id|orderId)=(\d{10,22})/i);
                if (m) orderId = m[1];
            }

            out.push({ src: fullSrc, thumbSrc: rawSrc, title, orderId, cardEl: snap });

            // 第一个没找到图的快照 dump 一下
            if (idx === 0 && !img) {
                console.warn('[taobao-dl] 第一个交易快照链接附近没找到商品图。');
                console.warn('snap href:', snap.getAttribute('href'));
                console.warn('snap parent outerHTML:', snap.parentElement?.outerHTML?.slice(0, 1000));
            }
        });

        console.log('[taobao-dl] 扫描统计:', stats);
        return out;
    }

    /** 找页面上所有「交易快照」可点击元素（不一定是 <a>，可能是 <span>/<button> 带 click handler）。 */
    function findSnapshotLinks() {
        const out = [];
        const seen = new Set();
        // 1) href 模式（最稳）
        document.querySelectorAll('a[href]').forEach(a => {
            const href = a.getAttribute('href') || '';
            if (/trade_snap|tradesnap|snap_pc|order_snap|jhs\/snap/i.test(href) && !seen.has(a)) {
                seen.add(a); out.push(a);
            }
        });
        // 2) 文本 / title 是「交易快照」的任何元素（清掉中英方括号和空白后比较）
        const norm = s => (s || '').replace(/[\[\]【】（）()\s]/g, '');
        document.querySelectorAll('a, span, button, div, em, i').forEach(el => {
            if (seen.has(el)) return;
            if (el.children.length > 2) return; // 只看叶子节点
            if (norm(el.textContent) === '交易快照' || norm(el.getAttribute('title')) === '交易快照') {
                seen.add(el); out.push(el);
            }
        });
        return out;
    }

    /**
     * 找页面上所有订单的「订单号 + 锚点节点」。
     * 多套策略叠加去重，确保不同版本的淘宝 DOM 都能命中：
     *   A. 解析所有 <a> 的 href，匹配 ?bizOrderId=NNN 之类参数（最稳）
     *   B. TreeWalker 扫文本节点 "订单号: NNN"（文本在同一个节点时命中）
     *   C. 扫小型元素 textContent "订单号: NNN"（文本被拆到多个子 span 时命中）
     */
    function findOrderMarkers() {
        const out = [];
        const seen = new Set();
        const ORDER_RE = /(?:订单号|订单编号|订单ID)[:：]?[\s​ ]*(\d{13,22})/;
        const HREF_RE = /(?:bizOrderId|orderId|order_id|trade_id|biz_order_id)=(\d{13,22})/i;

        function add(node, orderId, via) {
            if (!orderId || seen.has(orderId)) return;
            seen.add(orderId);
            out.push({ node, orderId, via });
        }

        // Strategy A: 链接 href 里的 bizOrderId
        document.querySelectorAll('a[href]').forEach(a => {
            const href = a.getAttribute('href') || '';
            const m = href.match(HREF_RE);
            if (m) add(a, m[1], 'href');
        });

        // Strategy B: 文本节点 "订单号: NNN"
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
        let node;
        while ((node = walker.nextNode())) {
            const m = (node.nodeValue || '').match(ORDER_RE);
            if (m && node.parentElement) add(node, m[1], 'text');
        }

        // Strategy C: 小元素 textContent（处理 "订单号:" 和数字被拆到两个 span 的情况）
        const candidates = [];
        document.querySelectorAll('div, span, td, li, p, dt, dd, label').forEach(el => {
            if (el.children.length > 30) return;
            const txt = (el.textContent || '').replace(/[\s​ ]+/g, ' ').trim();
            if (txt.length < 4 || txt.length > 300) return;
            const m = txt.match(ORDER_RE);
            if (m) candidates.push({ el, orderId: m[1], size: el.querySelectorAll('*').length });
        });
        // 偏向更小（更精确）的容器
        candidates.sort((a, b) => a.size - b.size);
        candidates.forEach(c => add(c.el, c.orderId, 'textContent'));

        return out;
    }

    /** 兼容多种懒加载属性取出真实图片 src。 */
    function getImgSrc(img) {
        return img.currentSrc
            || img.src
            || img.dataset.src
            || img.getAttribute('data-ks-lazyload')
            || img.getAttribute('data-original')
            || img.getAttribute('data-lazy-src')
            || '';
    }

    /**
     * 剥掉淘宝图片 URL 的尺寸后缀。
     * 常见形式：
     *   .../O1CN01xxx.jpg_60x60.jpg
     *   .../O1CN01xxx.jpg_120x120q90.jpg
     *   .../O1CN01xxx.jpg_.webp
     *   .../O1CN01xxx.jpg_400x400Q90s50.jpg_.webp
     * 目标：去掉文件名第一次出现 _NNNxNNN 之后的所有内容（保留原始扩展名）。
     */
    function normalizeImageUrl(url) {
        if (!cfg.stripSizeSuffix) return url;
        try {
            const u = new URL(url, location.href);
            // 协议升级到 https
            if (u.protocol === 'http:') u.protocol = 'https:';
            // 处理路径末段
            const path = u.pathname;
            // 形如 .../xxx.jpg_60x60.jpg 或 .../xxx.jpg_400x400Q90.jpg_.webp
            // 找到 ".jpg_" / ".png_" / ".webp_" 这种分隔点，把后面切掉
            const cut = path.search(/\.(jpg|jpeg|png|webp|gif|bmp)_/i);
            if (cut >= 0) {
                // 切到原扩展名结束
                const m = path.slice(cut).match(/^\.(jpg|jpeg|png|webp|gif|bmp)/i);
                u.pathname = path.slice(0, cut) + (m ? m[0] : '');
            } else {
                // 兜底：纯 _NNNxNNN.ext 后缀（少见）
                u.pathname = path.replace(/_\d+x\d+[^/]*$/, '');
            }
            // 清掉 OSS 处理参数
            u.search = '';
            return u.toString();
        } catch {
            return url;
        }
    }

    // ---------- 渲染列表 ----------
    function renderList(list) {
        const box = panel.querySelector('#tb-dl-list');
        if (!list.length) {
            box.innerHTML = `<div class="tb-dl-hint" style="text-align:center; padding:16px 0;">没扫到商品。试着滚动加载完整列表后再扫，或者打开 ⚙ 设置把「最小图片边长」改小。</div>`;
            return;
        }
        box.innerHTML = '';
        list.forEach((it, i) => {
            const row = document.createElement('div');
            row.className = 'tb-dl-row';
            row.dataset.idx = i;
            row.innerHTML = `
                <input type="checkbox" checked>
                <img src="${escapeAttr(it.thumbSrc)}" loading="lazy">
                <div class="meta">
                    <div class="t" title="${escapeAttr(it.title)}">${escapeHtml(it.title)}</div>
                    <div class="sub">${it.orderId ? '单号 ' + it.orderId : ''}</div>
                </div>
            `;
            row.querySelector('input').addEventListener('change', updateDownloadBtn);
            // 鼠标移上去高亮原页面对应卡片，便于核对
            row.addEventListener('mouseenter', () => it.cardEl && it.cardEl.style && (it.cardEl.style.outline = '2px solid #ff6a00'));
            row.addEventListener('mouseleave', () => it.cardEl && it.cardEl.style && (it.cardEl.style.outline = ''));
            box.appendChild(row);
        });
    }

    function updateDownloadBtn() {
        const n = panel.querySelectorAll('.tb-dl-row input[type=checkbox]:checked').length;
        const btn = panel.querySelector('button[data-act="download"]');
        btn.disabled = n === 0;
        btn.textContent = n ? `⬇ 下载选中 (${n})` : '⬇ 下载选中';
    }

    // ---------- 下载 ----------
    async function doDownload() {
        const rows = Array.from(panel.querySelectorAll('.tb-dl-row'));
        const selected = rows.filter(r => r.querySelector('input').checked);
        if (!selected.length) return;

        const prog = panel.querySelector('#tb-dl-progress');
        const progText = prog.querySelector('.text');
        const progBar = prog.querySelector('.bar > div');
        prog.style.display = '';

        const date = formatToday();
        let done = 0, ok = 0, fail = 0;

        for (const row of selected) {
            const idx = Number(row.dataset.idx);
            const it = items[idx];
            const visibleIdx = String(done + 1).padStart(3, '0');

            const ext = guessExt(it.src);
            const baseName = cfg.namingPattern
                .replace('{idx}', visibleIdx)
                .replace('{title}', it.title)
                .replace('{orderId}', it.orderId || 'noid')
                .replace('{date}', date);
            const fileName = sanitizeFileName(baseName) + '.' + ext;
            const savePath = (cfg.subfolder ? cfg.subfolder.replace(/\/+$/, '') + '/' : '') + fileName;

            progText.textContent = `(${done + 1}/${selected.length}) ${fileName}`;

            try {
                await downloadOne(it.src, savePath);
                row.classList.add('done');
                ok++;
            } catch (err) {
                row.classList.add('fail');
                row.title = '下载失败：' + (err && err.message || err);
                fail++;
            }
            done++;
            progBar.style.width = (done / selected.length * 100) + '%';

            if (cfg.delayMs > 0 && done < selected.length) await sleep(cfg.delayMs);
        }

        progText.textContent = `完成：成功 ${ok}，失败 ${fail}。文件夹「${cfg.subfolder}」在浏览器默认下载目录里。`;
    }

    function downloadOne(url, name) {
        return new Promise((resolve, reject) => {
            // GM_download 是最干净的方式：可指定子目录、不弹另存为对话框
            try {
                GM_download({
                    url,
                    name,
                    headers: { Referer: 'https://www.taobao.com/' },
                    saveAs: false,
                    onload: () => resolve(),
                    onerror: (e) => {
                        // 一些图片走 webp 但浏览器拒绝直接 GET，退化到 xhr blob
                        fallbackDownload(url, name).then(resolve, reject);
                    },
                    ontimeout: () => fallbackDownload(url, name).then(resolve, reject),
                });
            } catch (e) {
                fallbackDownload(url, name).then(resolve, reject);
            }
        });
    }

    function fallbackDownload(url, name) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url,
                responseType: 'blob',
                headers: { Referer: 'https://www.taobao.com/' },
                onload: (res) => {
                    if (res.status < 200 || res.status >= 400) return reject(new Error('HTTP ' + res.status));
                    const blob = res.response;
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(blob);
                    // 浏览器原生 a[download] 不支持子目录，这里把子目录拼进文件名做兜底
                    a.download = name.replace(/\//g, '_');
                    document.body.appendChild(a);
                    a.click();
                    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
                    resolve();
                },
                onerror: () => reject(new Error('network error')),
                ontimeout: () => reject(new Error('timeout')),
            });
        });
    }

    // ---------- 工具 ----------
    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    function sanitizeFileName(s) {
        return String(s || '')
            .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
            .replace(/[\s.]+$/g, '')
            .slice(0, 150) || 'untitled';
    }

    function guessExt(url) {
        const m = String(url).match(/\.(jpg|jpeg|png|webp|gif|bmp)(?:[?#]|$)/i);
        return (m ? m[1] : 'jpg').toLowerCase();
    }

    function formatToday() {
        const d = new Date();
        const p = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
    }
    function escapeAttr(s) { return escapeHtml(s); }

    function safeJson(s) { try { return JSON.parse(s); } catch { return {}; } }

    function makeDraggable(el, handle) {
        let sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
        handle.addEventListener('mousedown', (e) => {
            if (e.target.tagName === 'BUTTON') return;
            dragging = true;
            sx = e.clientX; sy = e.clientY;
            const rect = el.getBoundingClientRect();
            ox = rect.left; oy = rect.top;
            el.style.left = ox + 'px'; el.style.top = oy + 'px';
            el.style.right = 'auto'; el.style.bottom = 'auto';
            e.preventDefault();
        });
        window.addEventListener('mousemove', (e) => {
            if (!dragging) return;
            el.style.left = (ox + e.clientX - sx) + 'px';
            el.style.top  = (oy + e.clientY - sy) + 'px';
        });
        window.addEventListener('mouseup', () => dragging = false);
    }

    console.log('[taobao-dl] 已加载 v1.1.0');
})();
