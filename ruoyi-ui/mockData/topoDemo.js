/**
 * 链路关系图「生产规模复刻」演示数据（仅 mock 用，不影响真实接口）
 *
 * 生产上「微服务」组件一键展开后是 275 条链路 / 125 个节点 / 3 层（自上而下）：
 *   - 第 1 层 40 个入口（集群名 bpc@SZ-CS-SCYW-CSPROD@xxx-svc-nn）
 *   - 第 2 层 45 个中间节点（...@xxx-mid-nn）
 *   - 第 3 层 40 个叶子节点（...@xxx-leaf-nn）
 * 节点名刻意用三段式（和真实集群名一致），页面 topoLabelOf 会显示成 CSPROD@xxx-nn。
 *
 * 连线按「业务域」聚类（更接近生产的微服务调用关系）：
 *   - 同域内：入口组 → 对应中间组 → 对应叶子组（局部扇出，连线短、成簇）
 *   - 跨域：少量入口组 → 相邻叶子组的跨层长边（15 条）
 * 总规模严格保持 275 条链路 / 125 个节点 / 3 层。
 *
 * 集群节点演示：指向 db / es / redis / kafka 四类叶子的链路带 `node_cluster_name`
 * （如 `bpc@SZ-CS-SCYW-CSPROD@db-leaf-cluster`），同域 5 个叶子合并成一个集群节点，
 * 多条连线合并为一条；mysql / pg / oss / mongo 叶子的链路不带该字段，保持普通节点。
 *
 * 只在 `api/tool/systemProfile.js` 的 USE_TOPO_DEMO 为 true 时合并进画像：
 *   - 把「组件拓扑.微服务」换成这 125 个集群（每个 1 条主机记录）
 *   - 在「链路」末尾追加这 275 条链路（原有 49 条链路保持不动，其它组件不受影响）
 * 全部用固定规则生成，刷新页面数据不变。
 */

const CLUSTER_PREFIX = "bpc@SZ-CS-SCYW-CSPROD@";

const ROOT_BASE = ["auth", "pay", "card", "acct", "cust", "risk", "msg", "bill"];
const MID_BASE = ["app", "gw", "proxy", "svc", "biz", "core", "job", "mq", "cache"];
const LEAF_BASE = ["db", "es", "redis", "kafka", "mysql", "pg", "oss", "mongo"];
// 演示集群节点：这些叶子域的链路带 node_cluster_name，同域 5 个叶子合并成一个集群节点；
// 其余叶子域（mysql / pg / oss / mongo）不带该字段，仍按普通节点展示
const CLUSTERED_LEAF_BASE = ["db", "es", "redis", "kafka"];

function pad2(n) {
  return String(n).padStart(2, "0");
}

function buildGroups() {
  const rootGroups = [];
  ROOT_BASE.forEach((base) => {
    const arr = [];
    for (let k = 1; k <= 5; k += 1) {
      arr.push(CLUSTER_PREFIX + base + "-svc-" + pad2(k));
    }
    rootGroups.push(arr);
  });
  const midGroups = [];
  MID_BASE.forEach((base) => {
    const arr = [];
    for (let k = 1; k <= 5; k += 1) {
      arr.push(CLUSTER_PREFIX + base + "-mid-" + pad2(k));
    }
    midGroups.push(arr);
  });
  const leafGroups = [];
  LEAF_BASE.forEach((base) => {
    const arr = [];
    for (let k = 1; k <= 5; k += 1) {
      arr.push(CLUSTER_PREFIX + base + "-leaf-" + pad2(k));
    }
    leafGroups.push(arr);
  });
  return { rootGroups, midGroups, leafGroups };
}

function buildLinks(rootGroups, midGroups, leafGroups) {
  const out = [];
  const seen = new Set();
  const add = (a, b, desc) => {
    if (!a || !b || a === b) return false;
    const key = a + "\u0000" + b;
    if (seen.has(key)) return false;
    seen.add(key);
    const link = { fnode: a, snode: b };
    // 叶子节点归属集群：链路对象与 fnode/snode/desc 同级带 node_cluster_name
    const leaf = /@([a-z]+)-leaf-\d+$/.exec(b);
    if (leaf && CLUSTERED_LEAF_BASE.indexOf(leaf[1]) >= 0) {
      link.node_cluster_name = CLUSTER_PREFIX + leaf[1] + "-leaf-cluster";
    }
    if (desc) link.desc = desc;
    out.push(link);
    return true;
  };

  // ---------- 第 1 层 → 第 2 层：共 100 条 ----------
  // 覆盖优先：保证 45 个中间节点都有入边、40 个入口节点都有出边
  for (let g = 0; g < 8; g += 1) {
    for (let k = 0; k < 5; k += 1) {
      add(rootGroups[g][k], midGroups[g][k]);
    }
  }
  // 第 9 组中间节点（cache）挂到第 1 组入口下（跨域一点的归属）
  for (let k = 0; k < 5; k += 1) {
    add(rootGroups[0][k], midGroups[8][k]);
  }
  // 同域内继续补齐到 100 条（每个入口 2~3 条下游）
  let step = 0;
  while (out.length < 100 && step < 4000) {
    const g = step % 8;
    const rs = rootGroups[g];
    const ms = midGroups[g];
    const k = Math.floor(step / 8) % 5;
    const targets = [ms[(k + 1) % 5], ms[(k + 2) % 5], ms[(k + 3) % 5]];
    add(rs[k], targets[Math.floor(step / 40) % targets.length]);
    step += 1;
  }

  // ---------- 第 2 层 → 第 3 层：共 160 条 ----------
  const midStart = out.length;
  // 覆盖优先：45 个中间节点都有出边、40 个叶子节点都有入边
  for (let g = 0; g < 8; g += 1) {
    for (let k = 0; k < 5; k += 1) {
      add(midGroups[g][k], leafGroups[g][k]);
    }
  }
  // 第 9 组中间节点连到第 1 组叶子
  for (let k = 0; k < 5; k += 1) {
    add(midGroups[8][k], leafGroups[0][k]);
  }
  // 同域内补齐到 160 条
  step = 0;
  while (out.length - midStart < 160 && step < 6000) {
    const g = step % 9;
    const ms = midGroups[g];
    const ls = leafGroups[g % 8];
    const k = Math.floor(step / 9) % 5;
    const targets = [ls[(k + 1) % 5], ls[(k + 2) % 5], ls[(k + 3) % 5]];
    add(ms[k], targets[Math.floor(step / 45) % targets.length]);
    step += 1;
  }

  // ---------- 跨层长边（第 1 层 → 第 3 层）：15 条，跨到相邻业务域 ----------
  const longStart = out.length;
  step = 0;
  while (out.length - longStart < 15 && step < 1000) {
    const g = step % 8;
    const r = rootGroups[g][step % 5];
    const l = leafGroups[(g + 1) % 8][(step * 2 + 1) % 5];
    const ok = add(r, l, step < 3 ? "跨业务域调用（演示描述）" : "");
    step += 1;
    if (!ok && step > 500) break;
  }
  return out;
}

export function buildTopoDemoProfile(base) {
  const profile = JSON.parse(JSON.stringify(base || {}));
  const { rootGroups, midGroups, leafGroups } = buildGroups();
  const allNodes = rootGroups.flat().concat(midGroups.flat(), leafGroups.flat());
  const clusters = {};
  allNodes.forEach((name, i) => {
    const role = name.split("@")[2] || name;
    clusters[name] = [
      {
        limitCPU: 4,
        limitMemory: 8.192,
        replica: 2 + (i % 3),
        serviceName: role,
        net_zone_code: "BJ-DB/HCS/YW/HXYW",
      },
    ];
  });
  const topo = profile["组件拓扑"] || {};
  profile["组件拓扑"] = Object.assign({}, topo, { 微服务: clusters });
  const baseLinks = Array.isArray(profile["链路"]) ? profile["链路"] : [];
  profile["链路"] = baseLinks.concat(
    buildLinks(rootGroups, midGroups, leafGroups)
  );
  return profile;
}
