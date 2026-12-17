/**
 * 系统画像 - 链路关系图：数据规范化 + 按组件集群筛选 + 瀑布分层布局（纯函数，无 echarts 依赖）
 *
 * 数据契约（兼容后端两种格式）：
 *   1. 对象数组：[{ fnode: "A", snode: "B" }, ...]（生产网真实格式）
 *   2. 元组：[["A", "snode", "B"], ...] / [["A", "", "B"], ...] / [["A", "B"], ...]
 *      节点名是原始字符串（如 bpc@SZ-CS-SCYW-CSPROD@app-bpc），不带「组件类型/集群名」前缀
 *   两种格式都允许附带额外字段（desc 等），会原样透传到 edges 上供悬浮展示
 *
 * 布局思路（瀑布式、自上而下）：
 *   1. 破环：DFS 标记回边（指向「当前搜索栈上节点」的边）。去掉回边后图一定是 DAG，
 *      分层时把回边当成反向边参与最长路径计算 —— 否则整块强连通子图（如 agent→sso→agent）
 *      无法被 Kahn 处理，只能全部堆到最底层，产生贯穿全图的长连线
 *   2. Kahn 最长路径分层：层号 = 从任一根节点出发的最长路径长度，节点尽量往上靠
 *   3. 层内两轮重心法排序（先按父节点、再按子节点），减少连线交叉
 *   4. 层内等距展开，同一层节点水平居中
 *   5. 边曲率按 source/target 字典序取正负号：双向边（A→B 与 B→A）自动分开
 *      （该曲率公式与 echarts graph/lines 的二次贝塞尔控制点算法一致，
 *        两个系列传同一个值即可让「静态虚线」与「流动光点」严格重合）
 */

/**
 * 链路数据规范化：对象 / 三元组 / 二元组 → [{ source, target, ...附加字段 }]，
 * 去重、去自环、去脏数据。
 *
 * 除 source/target 外的字段原样透传（例如后端将来会加的 desc 链路描述）：拓扑绘制只认
 * source/target，但悬浮连线时要把描述展示出来，所以不能在这里把字段吃掉。
 */
export function normalizeLinks(raw) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  const seen = new Set();
  raw.forEach((item) => {
    let source;
    let target;
    let extra = null;
    if (Array.isArray(item)) {
      if (item.length >= 3) {
        source = item[0];
        target = item[2];
      } else if (item.length === 2) {
        source = item[0];
        target = item[1];
      }
      // 元组形式的附加字段：末尾挂一个对象（["A", "snode", "B", { desc: "..." }]）
      const tail = item[item.length - 1];
      if (tail && typeof tail === "object" && !Array.isArray(tail)) extra = tail;
    } else if (item && typeof item === "object") {
      source = item.fnode;
      target = item.snode;
      extra = item;
    }
    if (source == null || target == null) return;
    source = String(source).trim();
    target = String(target).trim();
    if (!source || !target || source === target) return;
    const key = source + "\u0000" + target;
    if (seen.has(key)) return;
    seen.add(key);
    const link = { source, target };
    if (extra) {
      Object.keys(extra).forEach((k) => {
        if (k === "fnode" || k === "snode" || k === "source" || k === "target") return;
        link[k] = extra[k];
      });
    }
    // 可选的集群字段：去空白，空串视为没有（保持普通节点）
    if (link.node_cluster_name != null) {
      const cn = String(link.node_cluster_name).trim();
      if (cn) link.node_cluster_name = cn;
      else delete link.node_cluster_name;
    }
    out.push(link);
  });
  return out;
}

/**
 * 按「组件下的集群名」筛链路 —— **顺着链路一路向下游展开**（纯函数）。
 *
 * 命中分两步：
 *   1. **定根**：传入的集群名就是根集合，起点要**全等**命中才算（不是「包含」）；
 *   2. **展开下游**：从根出发沿链路做可达性遍历 —— 根的直接下游、下游的下游、
 *      再下游……全部收进集合，最后把所有「起点落在集合里」的链路原样返回。
 *
 * 为什么不能只看第一层：真实链路是一条链，A→B 之后往往还有 B→C、C→D
 * （例如 MYSQL → CANAL → KAFKA → ES）。只看 `fnode === 集群名` 的话，
 * 选中 MYSQL 只能看到 MYSQL→CANAL 这一段，后半条链直接断掉；用户要的是
 * 「这个 key 连同它下游的所有连线都画出来」（孙子节点、曾孙节点都算）。
 *
 * 仍然**不看终点**：指向集合内的上游边不画 —— 选 MYSQL 不该把 NGINX→MYSQL
 * 也带出来（那是 NGINX 组件的视角）。所以这里是「向前的传递闭包」，不是「双向连通块」。
 *
 * 环不会死循环：visited 兼作可达集合，进过一次的节点不再入队
 * （HADOOP 的 bjb↔hfa 双向边这类数据很常见）。
 *
 * 一个集群名都拿不到（没选组件 / 组件下没有集群）时返回空数组 —— 调用方按
 * 「无链路」渲染占位，不要退回「显示全部」。
 *
 * @param {Array<{source:string,target:string}>} links normalizeLinks 的输出
 * @param {Array<string>} clusterNames 根节点名（组件拓扑第二层的 key / 集群关系里的节点名）
 * @returns {Array} 命中的链路（保持入参顺序）
 */
export function filterLinksByClusters(links, clusterNames) {
  const list = Array.isArray(links) ? links : [];
  // 根节点名来自对象 key / 数组元素，两侧可能带空白，先 trim 再参与全等比较
  const names = (Array.isArray(clusterNames) ? clusterNames : [])
    .map((n) => (n == null ? "" : String(n)).trim())
    .filter(Boolean);
  if (!names.length) return [];

  // 邻接表：起点 -> 下游终点[]。只用于「往下游走」，链路对象本身不改
  const outMap = new Map();
  list.forEach((link) => {
    if (!link) return;
    const from = link.source == null ? "" : String(link.source);
    const to = link.target == null ? "" : String(link.target);
    if (!from || !to) return;
    const outs = outMap.get(from);
    if (outs) outs.push(to);
    else outMap.set(from, [to]);
  });

  // 迭代 BFS（真实链路节点数可达数百，递归有栈溢出风险）
  const visited = new Set(names);
  const queue = names.slice();
  let head = 0;
  while (head < queue.length) {
    const outs = outMap.get(queue[head]);
    head += 1;
    if (!outs) continue;
    outs.forEach((to) => {
      if (visited.has(to)) return; // 环 / 重复下游：展开过就不再入队
      visited.add(to);
      queue.push(to);
    });
  }

  return list.filter((link) => {
    if (!link) return false;
    // fnode 侧不做 trim / 大小写折叠：要的就是「逐字相同」，宽松匹配会
    // 把「长得像但其实是另一个集群」的链路放进来，那正是要避免的
    const from = link.source == null ? "" : String(link.source);
    return from !== "" && visited.has(from);
  });
}

/**
 * DFS 标记回边：返回与 edges 等长的 reversed 标记数组。
 * 迭代实现（真实链路数据节点数可达数百，递归有栈溢出风险）。
 */
function markBackEdges(nodeIds, edges, outEdgeIdx) {
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map();
  nodeIds.forEach((id) => color.set(id, WHITE));
  const reversed = new Array(edges.length).fill(false);

  nodeIds.forEach((start) => {
    if (color.get(start) !== WHITE) return;
    color.set(start, GRAY);
    // 栈帧：[节点, 下一条待访问出边的下标]
    const stack = [[start, 0]];
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const outs = outEdgeIdx.get(frame[0]);
      if (frame[1] >= outs.length) {
        color.set(frame[0], BLACK);
        stack.pop();
        continue;
      }
      const ei = outs[frame[1]];
      frame[1] += 1;
      const to = edges[ei].target;
      const c = color.get(to);
      if (c === GRAY) {
        // 指向搜索栈上的祖先 ⇒ 回边（自环已在 normalizeLinks 剔除）
        reversed[ei] = true;
      } else if (c === WHITE) {
        color.set(to, GRAY);
        stack.push([to, 0]);
      }
      // BLACK：前向边 / 交叉边，方向保留（按 DFS 结束时间排序仍是有向无环的）
    }
  });
  return reversed;
}

/**
 * 构建瀑布拓扑
 * @param {Array<{source:string,target:string}>} links normalizeLinks 的输出
 * @param {Object} [options]
 * @param {number} [options.colGap]   层内水平间距（世界单位）
 * @param {number} [options.layerGap] 层间垂直间距（世界单位）
 * @param {number} [options.curveness] 边曲率（正数，实际符号按方向分配）
 * @returns {{
 *   nodes: Array<{id:string,layer:number,degree:number,inDegree:number,outDegree:number,x:number,y:number,isRoot:boolean}>,
 *   edges: Array<{source:string,target:string,depth:number,back:boolean,curveness:number}>,  // depth=跨层数，back=分层时被反向的回边
 *   layerCount:number, maxLayerSize:number, width:number, height:number,
 *   centerX:number, centerY:number
 * }}
 */
export function buildTopology(links, options = {}) {
  const opts = {
    colGap: 150,
    layerGap: 120,
    minGap: 0,
    curveness: 0.14,
    ...options,
  };
  const rawList = Array.isArray(links) ? links : [];

  // ---------- 0. 集群节点聚合（可选字段 node_cluster_name） ----------
  // 链路对象带 node_cluster_name 时：该链路的 snode 属于这个集群；所有同名集群里的
  // snode 合并成一个「集群节点」（内部 id 带前缀，避免和真实节点重名），指向它们的
  // 多条连线合并成一条（desc 去重后拼接）；没带该字段的链路保持普通节点。
  // 同一节点只要在任一带字段的链路里作为 snode 出现过，全局都归到该集群节点下，
  // 避免它在图上同时以「集群成员」和「普通节点」出现两次。
  const CLUSTER_ID_PREFIX = "__cluster__:";
  const clusterOf = new Map(); // 原始节点名 -> 集群名
  const clusterMembers = new Map(); // 集群名 -> [snode...]
  rawList.forEach((e) => {
    if (!e) return;
    const cn =
      e.node_cluster_name == null ? "" : String(e.node_cluster_name).trim();
    if (!cn) return;
    const node = e.target == null ? "" : String(e.target);
    if (!node) return;
    if (!clusterMembers.has(cn)) clusterMembers.set(cn, []);
    const arr = clusterMembers.get(cn);
    if (arr.indexOf(node) < 0) arr.push(node);
    if (!clusterOf.has(node)) clusterOf.set(node, cn);
  });
  const clusterIdOf = (cn) => CLUSTER_ID_PREFIX + cn;
  const clusterNameById = new Map();
  clusterMembers.forEach((_, cn) => clusterNameById.set(clusterIdOf(cn), cn));
  const mapNodeId = (id) => {
    const cn = clusterOf.get(id);
    return cn ? clusterIdOf(cn) : id;
  };
  const list = [];
  const effByKey = new Map();
  rawList.forEach((e) => {
    if (!e) return;
    const source = e.source == null ? "" : String(e.source);
    const target = e.target == null ? "" : String(e.target);
    if (!source || !target) return;
    const s = mapNodeId(source);
    const t = mapNodeId(target);
    if (s === t) return; // 合并进同一集群后的内部边，不画
    const key = s + "\u0000" + t;
    const prev = effByKey.get(key);
    if (prev) {
      // 多根连线合并成一根：desc 去重后用中文分号拼接，没有 desc 的忽略
      const add = e.desc == null ? "" : String(e.desc).trim();
      if (add) {
        const cur = prev.desc == null ? "" : String(prev.desc).trim();
        if (!cur) prev.desc = add;
        else if (cur.split("；").indexOf(add) < 0) prev.desc = cur + "；" + add;
      }
      return;
    }
    const eff = { ...e, source: s, target: t };
    effByKey.set(key, eff);
    list.push(eff);
  });

  // ---------- 1. 节点集合与邻接表（保持首次出现顺序） ----------
  const nodeIds = [];
  const idSet = new Set();
  const outMap = new Map(); // id -> target[]
  const inMap = new Map(); // id -> source[]
  const ensure = (id) => {
    if (idSet.has(id)) return;
    idSet.add(id);
    nodeIds.push(id);
    outMap.set(id, []);
    inMap.set(id, []);
  };
  list.forEach((e) => {
    ensure(e.source);
    ensure(e.target);
    outMap.get(e.source).push(e.target);
    inMap.get(e.target).push(e.source);
  });

  if (!nodeIds.length) {
    return {
      nodes: [],
      edges: [],
      layerCount: 0,
      maxLayerSize: 0,
      width: 0,
      height: 0,
      centerX: 0,
      centerY: 0,
    };
  }

  // 连带附加字段一起复制的浅拷贝：desc 这类描述要一路带到绘制层（悬浮连线时展示）
  const edges = list.map((e) => ({ ...e }));
  const outEdgeIdx = new Map(nodeIds.map((id) => [id, []]));
  edges.forEach((e, i) => outEdgeIdx.get(e.source).push(i));

  // ---------- 2. 破环：回边在分层时按反向计入 ----------
  const reversed = markBackEdges(nodeIds, edges, outEdgeIdx);
  const dagOut = new Map(nodeIds.map((id) => [id, []]));
  const dagIn = new Map(nodeIds.map((id) => [id, []]));
  edges.forEach((e, i) => {
    const u = reversed[i] ? e.target : e.source;
    const v = reversed[i] ? e.source : e.target;
    dagOut.get(u).push(v);
    dagIn.get(v).push(u);
  });

  // ---------- 3. Kahn 最长路径分层（去回边后必为 DAG，所有节点都会被处理） ----------
  const depth = new Map();
  const indeg = new Map();
  nodeIds.forEach((id) => {
    depth.set(id, 0);
    indeg.set(id, dagIn.get(id).length);
  });
  const roots = nodeIds.filter((id) => indeg.get(id) === 0);
  const queue = roots.slice();
  let head = 0;
  while (head < queue.length) {
    const u = queue[head];
    head += 1;
    const d = depth.get(u) + 1;
    dagOut.get(u).forEach((v) => {
      if (depth.get(v) < d) depth.set(v, d);
      const left = indeg.get(v) - 1;
      indeg.set(v, left);
      if (left === 0) queue.push(v);
    });
  }
  let maxDepth = 0;
  depth.forEach((d) => {
    if (d > maxDepth) maxDepth = d;
  });
  const layerCount = maxDepth + 1;

  // ---------- 4. 分层 + 层内排序（多轮重心法 + 相邻交换） ----------
  const layers = [];
  for (let i = 0; i < layerCount; i += 1) layers.push([]);
  nodeIds.forEach((id) => layers[depth.get(id)].push(id));
  const posOf = new Map(); // id -> 层内下标
  const slotOf = new Map(); // id -> 居中后的水平槽位（可为小数）
  const assignSlots = () => {
    layers.forEach((layer) => {
      layer.forEach((id, i) => {
        posOf.set(id, i);
        slotOf.set(id, i - (layer.length - 1) / 2);
      });
    });
  };
  assignSlots();
  // 邻居重心的均值（跨层邻居用其所在层的槽位，仍能反映大致方位）
  const bary = (id, neighbors) => {
    let sum = 0;
    let n = 0;
    neighbors.forEach((nb) => {
      const s = slotOf.get(nb);
      if (s == null) return;
      sum += s;
      n += 1;
    });
    return n ? sum / n : null;
  };
  // 只取「相邻层之间」的边参与排序与交叉计算（跨层长边不参与，避免把两端硬拽偏）
  const adjOut = new Map(nodeIds.map((id) => [id, []]));
  const adjIn = new Map(nodeIds.map((id) => [id, []]));
  nodeIds.forEach((u) => {
    dagOut.get(u).forEach((v) => {
      if (depth.get(v) === depth.get(u) + 1) {
        adjOut.get(u).push(v);
        adjIn.get(v).push(u);
      }
    });
  });
  // 4a. 多轮重心法：下扫按父节点对齐、上扫按子节点对齐，直到不再变化（最多 8 轮）
  for (let round = 0; round < 8; round += 1) {
    let moved = false;
    for (let i = 1; i < layerCount; i += 1) {
      const layer = layers[i];
      const before = layer.slice();
      layer.sort((a, b) => {
        const va = bary(a, adjIn.get(a));
        const vb = bary(b, adjIn.get(b));
        if (va == null && vb == null) return posOf.get(a) - posOf.get(b);
        if (va == null) return 1;
        if (vb == null) return -1;
        return va - vb;
      });
      if (layer.some((id, k) => id !== before[k])) moved = true;
      assignSlots();
    }
    for (let i = layerCount - 2; i >= 0; i -= 1) {
      const layer = layers[i];
      const before = layer.slice();
      layer.sort((a, b) => {
        const va = bary(a, adjOut.get(a));
        const vb = bary(b, adjOut.get(b));
        if (va == null && vb == null) return posOf.get(a) - posOf.get(b);
        if (va == null) return 1;
        if (vb == null) return -1;
        return va - vb;
      });
      if (layer.some((id, k) => id !== before[k])) moved = true;
      assignSlots();
    }
    if (!moved) break;
  }
  const swapDelta = (a, b) => {
    let d = 0;
    const oa = adjOut.get(a);
    const ob = adjOut.get(b);
    for (let i = 0; i < oa.length; i += 1) {
      for (let j = 0; j < ob.length; j += 1) {
        const xa = posOf.get(oa[i]);
        const xb = posOf.get(ob[j]);
        if (xa === xb) continue;
        d += (xa < xb ? 1 : 0) - (xa > xb ? 1 : 0);
      }
    }
    const ia = adjIn.get(a);
    const ib = adjIn.get(b);
    for (let i = 0; i < ia.length; i += 1) {
      for (let j = 0; j < ib.length; j += 1) {
        const xa = posOf.get(ia[i]);
        const xb = posOf.get(ib[j]);
        if (xa === xb) continue;
        d += (xa < xb ? 1 : 0) - (xa > xb ? 1 : 0);
      }
    }
    return d;
  };
  for (let round = 0; round < 10; round += 1) {
    let improved = false;
    for (let i = 0; i < layerCount; i += 1) {
      const layer = layers[i];
      for (let k = 0; k < layer.length - 1; k += 1) {
        const a = layer[k];
        const b = layer[k + 1];
        if (swapDelta(a, b) < 0) {
          layer[k] = b;
          layer[k + 1] = a;
          posOf.set(a, k + 1);
          posOf.set(b, k);
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  assignSlots();

  const maxLayerSize = layers.reduce((m, l) => Math.max(m, l.length), 0);

  // 4c. 可选：按连线把相连节点横向拉近（保持层内顺序不变，最小间距 minGap）。
  // 弹簧力让有连线的节点靠拢，再按层内顺序投影保证相邻节点不小于 minGap；
  // 这样同簇节点紧凑、不同簇之间自然留出空隙，连线更短。
  const xOf = new Map();
  if (opts.minGap && opts.minGap > 0) {
    layers.forEach((layer) => {
      layer.forEach((id, i) => {
        xOf.set(id, (i - (layer.length - 1) / 2) * opts.colGap);
      });
    });
    const kLink = 0.02;
    const iters = 140;
    for (let it = 0; it < iters; it += 1) {
      const force = new Map(nodeIds.map((id) => [id, 0]));
      edges.forEach((e) => {
        const xs = xOf.get(e.source);
        const xt = xOf.get(e.target);
        const f = (xt - xs) * kLink;
        force.set(e.source, force.get(e.source) + f);
        force.set(e.target, force.get(e.target) - f);
      });
      const cool = 0.5 * (1 - it / iters) + 0.15;
      nodeIds.forEach((id) => {
        const f = force.get(id) * cool;
        xOf.set(id, xOf.get(id) + Math.max(-25, Math.min(25, f)));
      });
      layers.forEach((layer) => {
        for (let i = 1; i < layer.length; i += 1) {
          const prev = xOf.get(layer[i - 1]);
          const cur = xOf.get(layer[i]);
          if (cur - prev < opts.minGap) xOf.set(layer[i], prev + opts.minGap);
        }
        const first = xOf.get(layer[0]);
        const last = xOf.get(layer[layer.length - 1]);
        const shift = -(first + last) / 2;
        layer.forEach((id) => xOf.set(id, xOf.get(id) + shift));
      });
    }
  } else {
    nodeIds.forEach((id) => xOf.set(id, slotOf.get(id) * opts.colGap));
  }
  let minX = Infinity;
  let maxX = -Infinity;
  nodeIds.forEach((id) => {
    const x = xOf.get(id);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  });

  // ---------- 5. 世界坐标（与画布尺寸无关，渲染时再等比映射） ----------
  const nodes = nodeIds.map((id) => {
    const clusterName = clusterNameById.get(id);
    const isCluster = clusterName != null;
    const node = {
      id,
      // 展示名：普通节点就是原名；集群节点显示 node_cluster_name
      displayName: isCluster ? clusterName : id,
      isCluster,
      layer: depth.get(id),
      degree: outMap.get(id).length + inMap.get(id).length,
      inDegree: inMap.get(id).length,
      outDegree: outMap.get(id).length,
      x: xOf.get(id),
      y: depth.get(id) * opts.layerGap,
      isRoot: indeg.get(id) === 0 && depth.get(id) === 0,
    };
    if (isCluster) {
      // 点击集群节点时展示：该集群下所有链路对象的 snode（去重，保持首次出现顺序）
      node.clusterMembers = (clusterMembers.get(clusterName) || []).slice();
    }
    return node;
  });

  const outEdges = edges.map((e, i) => {
    const from = depth.get(e.source);
    const to = depth.get(e.target);
    return {
      // 先摊开原始链路（desc 等附加字段），再用下面算出来的字段覆盖
      ...e,
      source: e.source,
      target: e.target,
      // 跨层数（负数代表向上回连，画的时候仍然按原方向画）
      depth: to - from,
      back: reversed[i],
      // 曲率符号按字典序分配：双向边自动分离；正负公式与 echarts 的控制点算法一致
      curveness: e.source < e.target ? opts.curveness : -opts.curveness,
    };
  });

  const centerY = (layerCount - 1) * 0.5 * opts.layerGap;
  const height = (layerCount - 1) * opts.layerGap + opts.layerGap * 0.6;
  return {
    nodes,
    edges: outEdges,
    layerCount,
    maxLayerSize,
    width: maxX - minX + opts.colGap,
    height,
    centerX: 0,
    centerY,
  };
}
