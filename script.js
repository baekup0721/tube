(() => {
  const ALL = "전체";
  const CACHE_KEY = "baekup-tube-meta-v1";

  // ---------- 유튜브 주소에서 영상 ID 뽑기 ----------
  function getId(url) {
    try {
      const u = new URL(url.trim());
      if (u.hostname.includes("youtu.be")) return u.pathname.slice(1).split("/")[0];
      if (u.searchParams.get("v")) return u.searchParams.get("v");
      const m = u.pathname.match(/\/(shorts|live|embed)\/([\w-]{6,})/);
      if (m) return m[2];
    } catch (e) {}
    return null;
  }

  // 블로그에 적어 둔 재생 시작 시간(?t=초) 유지
  function getStart(url) {
    const m = String(url).match(/[?&]t=(\d+)/);
    return m ? +m[1] : 0;
  }

  // ---------- 데이터 정리 ----------
  const playlists = (window.PLAYLISTS || PLAYLISTS).map((p) => ({
    name: p.name,
    // NU'EST 묶음: 사이드바에서 접히는 'NU'EST' 아래 구역(section)별로. 이름 앞 "NU'EST · "는 사이드바에서 빼고 보여 줌
    group: p.group || "",
    section: p.section || "",
    label: p.label || (p.group ? p.name.replace(/^.+? · /, "") : p.name), // data.js에 label이 있으면 사이드바·제목에 그 이름으로 표시 (같은 이름 목록이 이미 있을 때)
    description: p.description || "",
    songs: p.songs || [],
    ott: p.ott || [],
    subOtt: p.subOtt || {}, // 하위 메뉴별 다시보기 버튼 { "메뉴 이름": [{ name, url }] }
    videos: (p.videos || [])
      .map((v) => (typeof v === "string" ? { url: v } : v))
      // 맥에서 올린 제목은 한글 자모가 풀려 있어(NFD) 글자가 깨져 보이므로 합쳐 줌
      .map((v) => ({ ...v, title: v.title && v.title.normalize("NFC"), channel: v.channel && v.channel.normalize("NFC").trim() }))
      .map((v) => ({ ...v, id: getId(v.url), playlist: p.name, shorts: /\/shorts\//.test(v.url), start: getStart(v.url) }))
      .filter((v) => v.id),
  }));
  let TOP_NAMES = [], BOTTOM_NAMES = [], PROG_NAMES = [];
  // 재생목록 순서: 목록 안에서 가장 최근에 올라온 영상의 날짜가 최신인 순 (dates.js 기준)
  {
    const D = typeof UPLOAD_DATES !== "undefined" ? UPLOAD_DATES : {};
    const latest = (p) => p.videos.reduce((m, v) => (D[v.id] && D[v.id] > m ? D[v.id] : m), "");
    playlists.forEach((p) => { p.latest = latest(p); });
    // 날짜와 상관없이 맨 위('전체' 바로 아래)에 이 순서대로 둘 목록: 음원 → 앨범 관련 목록(발매 최신순)
    const TOP = ["음원", "RUSH MODE", "Can We Luv", "내일 내게 갈게", "OFF-ROAD", "Nutty Nutty", "Wet & Wild", "LOVE OR DIE", "What are we", "엘리베이터", "Absolute Zero", "굿잡 OST", "크레이지 러브 OST", "지금, 헤어지는 중입니다 OST", "Romanticize", "더 콜 2", "WAKE,N", "W, HERE", "커버"];
    // NU'EST 묶음 목록은 맨 아래에 data.js 순서 그대로
    const BOTTOM = playlists.filter((p) => p.group).map((p) => p.name);
    TOP_NAMES = TOP;
    BOTTOM_NAMES = BOTTOM;
    // '콘서트·팬미팅'과 '활동' 구역은 날짜와 상관없이 이 순서대로
    // '출연 프로그램'은 시작한 때 기준 최신순 (새 프로그램은 맨 앞에 추가)
    const PROG = ["헬스파머", "공동여행경비구역", "#9,700", "괴도 백호", "여행을 대신해 드립니다", "패연동", "메소드 클럽", "마리 앙투아네트", "빌드업", "게임의 왕 먹어보쇼", "아이돌 트럭", "아이돌 출발 드림팀Ⅱ", "버디보이즈", "더도어", "이퀄", "어나더클라스", "알타보이즈", "태양의 노래", "정글의 법칙"];
    PROG_NAMES = PROG;
    const CONCERT = ["RUSH MODE 스페셜 파티", "BAEKHoney DAY", "BAEKATION"];
    const ACT = ["페스티벌", "시상식·행사", "챌린지", "방송 프로그램", "YouTube 컨텐츠", "라디오", "광고", "화보", "인터뷰", "행사", "기타"];
    const rank = (p) => (TOP.includes(p.name) ? TOP.indexOf(p.name) - TOP.length : BOTTOM.includes(p.name) ? 1 + BOTTOM.indexOf(p.name) : PROG.includes(p.name) ? (PROG.indexOf(p.name) + 1) / 100 : CONCERT.includes(p.name) ? (CONCERT.indexOf(p.name) + 1) / 100 : ACT.includes(p.name) ? (ACT.indexOf(p.name) + 1) / 100 : 0);
    playlists.sort((a, b) => rank(a) - rank(b) || (a.latest < b.latest ? 1 : a.latest > b.latest ? -1 : 0));
  }
  // 두 목록에 같이 넣은 영상(예: 위문열차 FEELS는 위문열차·WAKE,N 둘 다)은 '전체'에서 한 번만
  const seen = new Set();
  const allVideos = playlists.flatMap((p) => p.videos).filter((v) => !seen.has(v.id) && seen.add(v.id));

  // ---------- 제목·채널명 캐시 ----------
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch (e) {}
  const saveCache = () => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) {} };

  async function fetchMeta(id) {
    if (cache[id]) return cache[id];
    const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
    const sources = [
      `https://www.youtube.com/oembed?url=${watch}&format=json`,
      `https://noembed.com/embed?url=${watch}`,
    ];
    for (const src of sources) {
      try {
        const res = await fetch(src);
        if (!res.ok) continue;
        const d = await res.json();
        if (d && d.title) {
          cache[id] = { title: d.title, channel: d.author_name || "" };
          saveCache();
          return cache[id];
        }
      } catch (e) {}
    }
    return null;
  }

  // ---------- 화면 요소 ----------
  const $ = (s) => document.querySelector(s);
  const grid = $(".grid"), nav = $(".playlist_nav"), chips = $(".chips");
  const head = $(".playlist_head"), empty = $(".empty"), search = $(".search_input");
  const findInput = $(".nav_find_input"); // 사이드바 '목록 찾기'
  // 모바일 동영상 보기 방식: "list" = 작은 썸네일 목록형(기본), "grid" = 큰 카드
  let viewMode = "list";
  try { viewMode = localStorage.getItem("baekup-view") || "list"; } catch (e) {}


  // 보기(kind): "all" = 재생목록 전체, "song:노래" = 하위 메뉴
  // 종류(type): "video" = 동영상, "shorts" = Shorts — 제목 아래 버튼으로 전환
  // 주소: #재생목록 / #재생목록/song/노래 / 끝에 /shorts 가 붙으면 Shorts
  // Shorts가 메인인 재생목록: 처음 열면 Shorts가 보이고, Shorts 버튼이 앞에 옴
  const SHORTS_FIRST = ["챌린지"];
  const defaultType = (name) => (SHORTS_FIRST.includes(name) ? "shorts" : "video");
  function parseHash() {
    const parts = decodeURIComponent(location.hash.slice(1)).split("/");
    let name = parts[0];
    let t = defaultType(name);
    if (parts.length > 1 && (parts[parts.length - 1] === "shorts" || parts[parts.length - 1] === "video")) { t = parts.pop(); }
    let k = "all";
    if (parts[1] === "song" && parts[2]) k = "song:" + parts.slice(2).join("/");
    if (!name || (name !== ALL && !playlists.some((p) => p.name === name))) name = ALL;
    return [name, k, t];
  }
  let [current, kind, type] = parseHash();

  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const playlistOf = (name) => playlists.find((p) => p.name === name);
  const listOf = (name) => (name === ALL ? allVideos : playlistOf(name).videos);
  // 하위 메뉴(또는 재생목록 전체)의 영상. 동영상과 쇼츠가 같이 들어 있음
  function kindList(name, k) {
    const list = listOf(name);
    if (k.startsWith("song:")) return list.filter((v) => [].concat(v.song || []).includes(k.slice(5)));
    return list;
  }
  // 그중 동영상만 / 쇼츠만
  const viewList = (name, k, t) => kindList(name, k).filter((v) => (t === "shorts" ? v.shorts : !v.shorts));
  const countOf = (name, k, t) => (t ? viewList(name, k, t) : kindList(name, k)).length;
  const songsOf = (name) => (name === ALL ? [] : (playlistOf(name).songs || []).filter((s) => countOf(name, "song:" + s) > 0));
  const baseList = () => viewList(current, kind, type);
  // 없는 하위 메뉴면 재생목록 전체로, 동영상이 없으면 Shorts로 (반대도)
  function fixKind() {
    if (kind.startsWith("song:") && !songsOf(current).includes(kind.slice(5))) kind = "all";
    if (type === "video" && countOf(current, kind, "video") === 0) type = "shorts";
    if (type === "shorts" && countOf(current, kind, "shorts") === 0) type = "video";
  }
  const subsOf = (name) => songsOf(name).map((s) => ["song:" + s, s]);

  // 사이드바 구역: 목록은 다 보이고 사이에 구역 제목만. 구역 안은 위의 정렬(최신순) 그대로.
  // 여기에 없는 새 목록은 '활동'으로 들어감
  // 콘서트·팬미팅 = 백호(소속사)가 직접 연 공연·팬미팅 / 활동 = 주최가 다른 무대와 출연
  const SECTIONS = [
    ["음악", (n) => TOP_NAMES.includes(n)],
    ["백호 채널", (n) => ["디스이즈백호", "BAEKHO(KANG DONG HO)", "NU'EST"].includes(n)],
    ["출연 프로그램", (n) => PROG_NAMES.includes(n)],
    ["콘서트·팬미팅", (n) => ["RUSH MODE 스페셜 파티", "BAEKHoney DAY", "BAEKATION"].includes(n)],
    ["NU'EST", (n) => playlistOf(n).group === "NU'EST"],
    ["NU'EST W", (n) => playlistOf(n).group === "NU'EST W"],
    ["활동", () => true],
  ];
  const ORDER = ["음악", "백호 채널", "콘서트·팬미팅", "출연 프로그램", "활동", "NU'EST", "NU'EST W"];
  const sectionOf = (n) => SECTIONS.find(([, f]) => f(n))[0];

  // NU'EST 묶음 펼침 상태 (지금 보는 목록이 그 안이면 자동으로 펼침)
  // 묶음(NU'EST, NU'EST W)마다 따로 펼침 상태
  let groupOpen = {};
  try { groupOpen = JSON.parse(localStorage.getItem("baekup-group-open")) || {}; } catch (e) {}
  const saveGroupOpen = () => { try { localStorage.setItem("baekup-group-open", JSON.stringify(groupOpen)); } catch (e) {} };
  function navItem(name) {
    const p = playlistOf(name);
    const label = name === ALL ? "전체" : p.label;
    const mainActive = name === current && kind === "all";
    let html = `<li><button data-name="${esc(name)}" data-kind="all" class="${mainActive ? "active" : ""}">
        <span>${esc(label)}</span><span class="count">${countOf(name, "all")}</span>
      </button>`;
    if (name === current) {
      html += subsOf(name).map(([k, sub]) => `<button class="nav_sub ${kind === k ? "active" : ""}" data-name="${esc(name)}" data-kind="${esc(k)}">
          <span>${esc(sub)}</span><span class="count">${countOf(name, k)}</span>
        </button>`).join("");
    }
    return html + "</li>";
  }
  // 목록 찾기: 목록 이름이나 하위 메뉴 이름에 글자가 들어 있으면 보임 (찾는 동안은 묶음도 펼침)
  const navQuery = () => (findInput ? findInput.value.trim().toLowerCase() : "");
  const navMatch = (name, q) => {
    if (name === ALL) return false;
    const p = playlistOf(name);
    return [p.label, p.name, ...(p.songs || [])].some((t) => String(t).toLowerCase().includes(q));
  };
  function renderNav() {
    const q = navQuery();
    let names = [ALL, ...ORDER.flatMap((sec) => playlists.filter((p) => sectionOf(p.name) === sec).map((p) => p.name))];
    if (q) names = names.filter((n) => navMatch(n, q));
    let prevSec = null, prevSub = null;
    nav.innerHTML = names.map((name) => {
      const sec = name === ALL ? null : sectionOf(name);
      const p = name === ALL ? null : playlistOf(name);
      if (p && p.group) {
        // 접히는 묶음: 제목 버튼 + (펼쳤을 때) 구역 제목과 목록
        let html = "";
        const open = !!q || !!groupOpen[p.group];
        if (p.group !== prevSec) {
          html += `<li class="nav_section nav_group_head"><button class="nav_group_btn" data-group="${esc(p.group)}" aria-expanded="${open}">
            <span>${esc(p.group)}</span><span class="nav_group_icon" aria-hidden="true">${open ? "▴" : "▾"}</span></button></li>`;
          prevSec = p.group;
          prevSub = null;
        }
        if (!open) return html;
        if (p.section !== prevSub) { html += `<li class="nav_subsection">${esc(p.section)}</li>`; prevSub = p.section; }
        return html + navItem(name);
      }
      const head = sec && sec !== prevSec ? `<li class="nav_section">${esc(sec)}</li>` : "";
      prevSec = sec || prevSec;
      return head + navItem(name);
    }).join("") || `<li class="nav_none">찾는 목록이 없어요.</li>`;
    // 모바일·태블릿 칩: 재생목록 전체를 늘어놓지 않고, 지금 연 목록의 하위 메뉴만 (목록 이동은 왼쪽 위 메뉴 버튼)
    const subs = current === ALL ? [] : subsOf(current);
    chips.innerHTML = subs.length ? [["all", "전체"], ...subs].map(([k, label]) => `<button class="chip ${kind === k ? "active" : ""}" data-name="${esc(current)}" data-kind="${esc(k)}" role="tab">${esc(label)}</button>`).join("") : "";
    chips.parentNode.hidden = !subs.length;
    requestAnimationFrame(updateChipBtns);
  }

  // 정렬: 유튜브 업로드 날짜(dates.js) 기준
  const DATES = typeof UPLOAD_DATES !== "undefined" ? UPLOAD_DATES : {};
  const TIMES = typeof UPLOAD_TIMES !== "undefined" ? UPLOAD_TIMES : {}; // 같은 날 순서용 시각 (dates.js)
  const SORTS = [["new", "최신순"], ["old", "오래된순"], ["title", "제목순"]];
  let sortBy = "new";
  // 같은 날 올라온 영상은 제목의 회차 표시로 순서를 추정 (EP.1-2, 1-3, (2), 2부, Part 3, #4 …). 오래된순 기준 예고가 앞, BONUS가 뒤
  function partKey(t) {
    const s = t || "";
    let m = s.match(/EP\.?\s?(\d+)\s?[-_.]\s?(\d+)/i) || s.match(/(\d+)\s?-\s?(\d+)(?!\d)/);
    if (m) return [+m[1], +m[2]];
    m = s.match(/EP\.?\s?(\d+)/i) || s.match(/(\d+)\s?(?:부|편|탄)/) || s.match(/(?:Part|pt)\.?\s?(\d+)/i) || s.match(/\((\d+)\)/) || s.match(/#(\d+)(?!\d)/);
    if (m) return [0, +m[1]];
    if (/예고|teaser|preview|선공개/i.test(s)) return [-1, 0];
    if (/bonus|보너스|비하인드|behind/i.test(s)) return [999, 0];
    return [500, 0];
  }
  const cmpPart = (a, b) => {
    const x = partKey(a.title), y = partKey(b.title);
    return x[0] - y[0] || x[1] - y[1];
  };
  function sorted(list) {
    const arr = [...list];
    // 날짜 + 시각(있으면)으로 비교: 같은 날은 시각이 있는 영상끼리 시각 순, 없으면 회차 추정
    const d = (v) => (DATES[v.id] || "") + (DATES[v.id] && TIMES[v.id] ? " " + TIMES[v.id] : "");
    if (sortBy === "new") arr.sort((a, b) => (d(b) > d(a) ? 1 : d(b) < d(a) ? -1 : cmpPart(b, a))); // 최신순은 같은 날도 뒷 회차가 먼저
    if (sortBy === "old") arr.sort((a, b) => (!d(a) ? 1 : !d(b) ? -1 : d(a) > d(b) ? 1 : d(a) < d(b) ? -1 : cmpPart(a, b)));
    if (sortBy === "title") arr.sort((a, b) => (a.title || "").localeCompare(b.title || "", "ko"));
    return arr;
  }
  // 구간 표시: 첫 시작 시각만 "24:36부터" (구간이 여러 개라도 똑같이, 링크도 첫 시각부터 재생)
  const rangeLabel = (r) => `${String(r).split(",")[0].split(/[-~–]/)[0].replace(/\s*등$/, "").trim()}부터`;
  const fmtTime = (s) => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    const p = (n) => String(n).padStart(2, "0");
    return h ? `${h}:${p(m)}:${p(x)}` : `${m}:${p(x)}`;
  };
  const fmtDate = (s) => (s ? s.replace(/-/g, ".") : "");

  function renderHead() {
    const p = current === ALL ? null : playlists.find((p) => p.name === current);
    const subName = kind.startsWith("song:") ? kind.slice(5) : "";
    const name = (p ? (p.group ? p.name : p.label) : "전체 영상") + (subName ? " · " + subName : "");
    const options = SORTS.map(([k, label]) => `<option value="${k}" ${k === sortBy ? "selected" : ""}>${label}</option>`).join("");
    // 동영상·Shorts 전환 버튼 (둘 다 있을 때만)
    const nv = countOf(current, kind, "video"), ns = countOf(current, kind, "shorts");
    const tabs = nv && ns ? `<div class="type_tabs" role="tablist">${(defaultType(current) === "shorts" ? [["shorts", "Shorts", ns], ["video", "동영상", nv]] : [["video", "동영상", nv], ["shorts", "Shorts", ns]]).map(([t, label, n]) => `<button class="type_tab ${type === t ? "active" : ""}" data-type="${t}" role="tab" aria-selected="${type === t}">${label} <span>${n}</span></button>`).join("")}</div>` : "";
    // 보기 전환 버튼 (모바일 동영상에서만 보임)
    const viewBtn = `<button class="view_toggle" type="button" aria-label="${viewMode === "list" ? "큰 카드로 보기" : "목록으로 보기"}" title="${viewMode === "list" ? "큰 카드로 보기" : "목록으로 보기"}">${viewMode === "list"
      ? '<svg viewBox="0 0 24 24" width="18" height="18"><rect x="4" y="4" width="16" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="14" width="16" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="5" width="7" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="14" width="7" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13 7.5h8M13 16.5h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'}</button>`;
    head.innerHTML = `<div class="head_row"><h1>${esc(name)} <small>${countOf(current, kind)}개</small></h1>`
      + `<div class="head_tools">${type === "video" ? viewBtn : ""}<select class="sort_select" aria-label="정렬">${options}</select></div></div>`
      + (p && p.description ? `<p>${esc(p.description)}</p>` : "")
      + ((() => { const list = p ? (subName && p.subOtt[subName]) || (subName ? [] : p.ott) : []; return list.length ? `<div class="ott_links">${list.map((o) => `<a class="ott_link" href="${esc(o.url)}" target="_blank" rel="noopener" title="${esc(o.name)}에서 다시보기">${esc(o.name)}</a>`).join("")}</div>` : ""; })())
      + tabs;
  }

  // 채널 동그라미: 채널명이 있으면 첫 글자, 없으면 노란 원에 삼각형이 뚫린 재생 아이콘
  const PLAY_ICON = '<svg viewBox="0 0 48 48" width="36" height="36"><path fill="currentColor" fill-rule="evenodd" d="M24 0a24 24 0 1 1 0 48a24 24 0 1 1 0-48zM19 14.5v19l15.5-9.5z"/></svg>';
  // 채널 프로필 사진: channels.js의 CHANNEL_IMAGES에 있으면 사진, 없으면 첫 글자
  const IMAGES = typeof CHANNEL_IMAGES !== "undefined" ? CHANNEL_IMAGES : {};
  function avatarInner(name) {
    if (!name) return PLAY_ICON;
    if (IMAGES[name]) return `<img src="${esc(IMAGES[name])}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
    return esc(name.charAt(0));
  }
  function avatarClass(name) {
    if (!name) return "avatar avatar_play";
    return IMAGES[name] ? "avatar avatar_img" : "avatar";
  }
  function setAvatar(el, channel) {
    const name = (channel || "").trim();
    el.className = avatarClass(name);
    el.innerHTML = avatarInner(name);
  }
  const avatarHtml = (channel) => {
    const name = (channel || "").trim();
    return `<div class="${avatarClass(name)}">${avatarInner(name)}</div>`;
  };

  // 썸네일: 고화질부터 시도하고, 없으면 다음 크기로 (없는 크기는 120x90 회색 그림이 오거나 오류)
  // 동영상: hq720(1280x720, 검은 띠 없음) → sddefault(640x480) → hqdefault(480x360)
  //   모바일(640px 이하)은 카드가 작아 sddefault부터 (hq720은 한 장 평균 약 140KB라 데이터 절약)
  // Shorts: hq720(가운데 세로 부분 405x720) → sddefault → hqdefault
  const SMALL = window.matchMedia("(max-width: 640px)").matches;
  const VIDEO_THUMBS = SMALL ? ["sddefault", "hqdefault"] : ["hq720", "sddefault", "hqdefault"];
  const SHORT_THUMBS = ["hq720", "sddefault", "hqdefault"];
  const thumbSrc = (id, k) => `https://i.ytimg.com/vi/${id}/${k}.jpg`;
  window.thumbNext = (img) => {
    const list = img.dataset.shorts === "1" ? SHORT_THUMBS : VIDEO_THUMBS;
    const step = +img.dataset.step + 1;
    if (step >= list.length) { img.parentNode.classList.add("fallback"); return; }
    img.dataset.step = step;
    img.src = thumbSrc(img.closest(".card").dataset.id, list[step]);
  };

  function card(v) {
    const m = { title: v.title, channel: v.channel, ...(!v.title || !v.channel ? cache[v.id] : {}) };
    const title = v.title || (m && m.title);
    const channel = v.channel || (m && m.channel);
    const href = v.shorts ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}${v.start ? `&t=${v.start}s` : ""}`;
    return `
      <a class="card" href="${href}" target="_blank" rel="noopener" data-id="${v.id}">
        <div class="thumb">
          <img src="${thumbSrc(v.id, v.shorts ? SHORT_THUMBS[0] : VIDEO_THUMBS[0])}" alt="" loading="lazy" data-step="0" data-shorts="${v.shorts ? 1 : 0}"
               onload="if (this.naturalWidth <= 120) thumbNext(this)" onerror="thumbNext(this)">
          ${current === ALL ? `<span class="tag">${esc(v.playlist)}</span>` : ""}
          ${v.range ? `<span class="start">${esc(rangeLabel(v.range))}</span>` : v.start ? `<span class="start">${fmtTime(v.start)}부터</span>` : ""}
          ${v.note ? `<span class="note">백호 ${esc(v.note)}</span>` : ""}
          <span class="play"><svg viewBox="0 0 48 48" width="40" height="40"><path fill="currentColor" fill-rule="evenodd" d="M24 0a24 24 0 1 1 0 48a24 24 0 1 1 0-48zM19 14.5v19l15.5-9.5z"/></svg></span>
        </div>
        <div class="meta">
          ${avatarHtml(channel)}
          <div class="info">
            <h3 class="title ${title ? "" : "skeleton"}">${esc(title || "불러오는 중…")}</h3>
            <div class="channel ${channel ? "" : "skeleton"}">${esc(channel || "채널")}</div>
            ${DATES[v.id] ? `<div class="date">${fmtDate(DATES[v.id])}</div>` : ""}
          </div>
        </div>
      </a>`;
  }

  // 영상이 수천 개라 한 번에 다 그리지 않고, 처음엔 첫 화면 분량(FIRST개)만, 화면 아래에 닿을 때마다 PAGE개씩 더 그립니다.
  const FIRST = 24;
  const PAGE = 48;
  const more = $(".grid_more");
  let filtered = [];
  let shownCount = 0;

  function searchText(v) {
    const m = cache[v.id] || {};
    return ((v.title || m.title || "") + " " + (v.channel || m.channel || "")).toLowerCase();
  }

  function renderGrid() {
    const list = baseList();
    grid.classList.toggle("grid_shorts", type === "shorts");
    grid.classList.toggle("grid_list", type === "video" && viewMode === "list");
    const q = search.value.trim().toLowerCase();
    filtered = sorted(q ? list.filter((v) => searchText(v).includes(q)) : list);
    grid.innerHTML = "";
    shownCount = 0;
    empty.hidden = filtered.length > 0;
    renderMore(FIRST);
  }

  function renderMore(n = PAGE) {
    const slice = filtered.slice(shownCount, shownCount + n);
    grid.insertAdjacentHTML("beforeend", slice.map(card).join(""));
    shownCount += slice.length;
    // 다 그렸으면 불러오는 중 표시를 숨김
    more.classList.toggle("done", shownCount >= filtered.length);
    // 화면이 커서 그린 뒤에도 아래 끝이 보이면 감지가 다시 안 일어나므로 바로 더 그림
    requestAnimationFrame(() => {
      if (shownCount < filtered.length && more.getBoundingClientRect().top < window.innerHeight + 600) renderMore();
    });
    // 비어 있는 제목·채널명 채우기
    slice.forEach(async (v) => {
      if (v.title && v.channel) return;
      const m = await fetchMeta(v.id);
      const el = grid.querySelector(`[data-id="${v.id}"]`);
      if (!el) return;
      const title = v.title || (m && m.title) || "제목을 불러올 수 없어요";
      const channel = v.channel || (m && m.channel) || "";
      el.querySelector(".title").textContent = title;
      el.querySelector(".title").classList.remove("skeleton");
      const ch = el.querySelector(".channel");
      ch.textContent = channel;
      ch.classList.remove("skeleton");
      setAvatar(el.querySelector(".avatar"), channel);
    });
  }

  new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && shownCount < filtered.length) renderMore();
  }, { rootMargin: "600px 0px" }).observe(more);

  function select(name, k, t) {
    current = name;
    if (name !== ALL && playlistOf(name).group) groupOpen[playlistOf(name).group] = true;
    kind = k || "all";
    type = t || defaultType(name);
    fixKind();
    const tail = (kind.startsWith("song:") ? "/song/" + kind.slice(5) : "") + (type !== defaultType(name) ? "/" + type : "");
    const hash = name === ALL && !tail ? "" : "#" + encodeURIComponent(name + tail);
    history.replaceState(null, "", hash || location.pathname);
    document.body.classList.remove("nav_open");
    renderNav(); renderHead(); renderGrid();
    window.scrollTo({ top: 0 });
  }

  // ---------- 칩 줄 펼치기 ----------
  // 한 줄에 다 안 들어가면 오른쪽 끝에 펼침 버튼. 누르면 여러 줄로 다 보임
  const chipWrap = $(".chips_wrap"), chipMore = $(".chips_more");
  function updateChipBtns() {
    const open = chipWrap.classList.contains("open");
    const over = open || chips.scrollWidth > chips.clientWidth + 2;
    chipMore.hidden = !over;
    chipWrap.classList.toggle("has_more", over);
  }
  chipMore.addEventListener("click", () => {
    const open = chipWrap.classList.toggle("open");
    chipMore.setAttribute("aria-expanded", open);
    chipMore.setAttribute("aria-label", open ? "하위 메뉴 접기" : "하위 메뉴 펼치기");
    updateChipBtns();
  });
  window.addEventListener("resize", updateChipBtns);

  // NU'EST 묶음 접기·펼치기
  nav.addEventListener("click", (e) => {
    const b = e.target.closest(".nav_group_btn");
    if (!b) return;
    groupOpen[b.dataset.group] = !groupOpen[b.dataset.group];
    saveGroupOpen();
    renderNav();
  });
  [nav, chips].forEach((el) => el.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-name]");
    if (!b) return;
    if (findInput && findInput.value) findInput.value = ""; // 목록을 고르면 찾기 칸은 비움
    select(b.dataset.name, b.dataset.kind);
  }));
  if (findInput) findInput.addEventListener("input", renderNav);

  // ---------- 로고 글자: 새로고침한 것처럼 처음 상태(전체)로 ----------
  $(".logo_text").addEventListener("click", (e) => {
    e.preventDefault();
    search.value = "";
    if (findInput) findInput.value = "";
    sortBy = "new";
    chipWrap.classList.remove("open");
    document.body.classList.remove("search_open");
    select(ALL);
    const side = $(".sidebar");
    if (side) side.scrollTop = 0;
  });

  // ---------- 모바일 검색: 돋보기를 누르면 검색창이 펼쳐짐 ----------
  const openSearch = (open) => {
    document.body.classList.toggle("search_open", open);
    if (open) search.focus();
  };
  $(".search_toggle").addEventListener("click", () => openSearch(true));
  $(".search_close").addEventListener("click", () => {
    if (search.value) { search.value = ""; renderGrid(); }
    openSearch(false);
  });
  search.addEventListener("keydown", (e) => { if (e.key === "Escape") $(".search_close").click(); });
  let searchTimer;
  search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderGrid, 150);
  });
  // 지금 보는 재생목록이 사이드바 화면 안에 보이도록 스크롤 (새로고침·메뉴 열 때)
  function revealActive() {
    const side = $(".sidebar");
    const a = side && (side.querySelector("button.active[data-kind='all']") || side.querySelector("button.active"));
    if (!a) return;
    const sr = side.getBoundingClientRect(), ar = a.getBoundingClientRect();
    if (ar.top < sr.top + 40 || ar.bottom > sr.bottom - 40) side.scrollTop += ar.top - sr.top - side.clientHeight / 3;
  }
  $(".menu_btn").addEventListener("click", () => { document.body.classList.toggle("nav_open"); requestAnimationFrame(revealActive); });
  $(".scrim").addEventListener("click", () => document.body.classList.remove("nav_open"));
  window.addEventListener("hashchange", () => {
    const [n, k, t] = parseHash();
    if (n !== current || k !== kind || t !== type) select(n, k, t);
  });

  // ---------- 펼침 메뉴: 로고 호랑이(BAEK UP 바로가기), 링크 버튼(백호 공식 SNS) ----------
  const drops = [...document.querySelectorAll(".drop")];
  const setDrop = (d, open) => {
    d.classList.toggle("open", open);
    d.querySelector(".drop_btn").setAttribute("aria-expanded", open);
  };
  drops.forEach((d) => d.querySelector(".drop_btn").addEventListener("click", () => {
    const open = !d.classList.contains("open");
    drops.forEach((x) => setDrop(x, false));
    setDrop(d, open);
  }));
  document.addEventListener("click", (e) => drops.forEach((d) => { if (!d.contains(e.target)) setDrop(d, false); }));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") drops.forEach((d) => setDrop(d, false)); });

  // ---------- 맨 위로 버튼: 위로 스크롤할 때만 오른쪽 아래에 나타남 ----------
  const toTop = $(".to_top");
  let lastY = window.scrollY;
  window.addEventListener("scroll", () => {
    const y = window.scrollY;
    if (y < 400) toTop.classList.remove("show"); // 맨 위 근처에서는 숨김
    else if (y < lastY - 4) toTop.classList.add("show"); // 위로 스크롤
    else if (y > lastY + 4) toTop.classList.remove("show"); // 아래로 스크롤
    lastY = y;
  }, { passive: true });
  toTop.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    toTop.classList.remove("show");
  });

  // 동영상 ↔ Shorts 전환 (재생목록·하위 메뉴는 그대로)
  head.addEventListener("click", (e) => {
    const v = e.target.closest(".view_toggle");
    if (v) {
      viewMode = viewMode === "list" ? "grid" : "list";
      try { localStorage.setItem("baekup-view", viewMode); } catch (e) {}
      renderHead(); renderGrid();
      return;
    }
    const b = e.target.closest(".type_tab");
    if (b && b.dataset.type !== type) select(current, kind, b.dataset.type);
  });
  head.addEventListener("change", (e) => {
    if (!e.target.matches(".sort_select")) return;
    sortBy = e.target.value;
    renderGrid();
  });

  if (current !== ALL && playlistOf(current).group) groupOpen[playlistOf(current).group] = true;
  fixKind();
  renderNav(); renderHead(); renderGrid();
  requestAnimationFrame(revealActive);
})();
