/**
 * 异常问题页面 —— 演示数据（USE_MOCK = true 时生效）
 * ==========================================================================
 * 只在 _mockFlagAbnormalIssue.js 的 USE_MOCK 为 true 时被动态加载，
 * 关掉开关后这个文件和它的数据不会进页面的运行路径。
 *
 * 数据设计成**自洽**的：列表里的每一行都能在「节点明细」里找到对应的原子和函数，
 * 所以点开任意一行都能看到展开内容，不会出现「一堆匹配不上」。
 *
 * ⚠️ 改状态要改**模块级 store**（ISSUES / NODES），不要改返回出去的副本 ——
 *    getIssueList / queryAotmOfNode 都给的是深拷贝（`JSON.parse(JSON.stringify())`），
 *    改副本页面看不到变化，表现是「提示成功但状态没变」。
 * ==========================================================================
 */

/* ------------------------------ 数据源 ------------------------------ */

/**
 * 节点 -> 原子 -> 函数。
 * 一个节点下只放一个原子（真实场景可能多个，页面按 id 找，不依赖顺序）。
 */
const NODES = [
  {
    nodeId: 550610,
    nodeName: "PAY-ITSM-发布节点-01",
    planId: 98858,
    atomId: 1310537,
    atomName: "集群状态验证(中间件)",
    atomStatus: "FAILED",
    idc: "BJ-08",
    planName: "PAY_ITSM_2026-11-30",
    beginTime: "2026-11-30 20:00:00",
    planStart: "2026-11-30 20:00:00",
    planEnd: "2026-11-30 21:00:00",
    startTime: "2026-11-30 20:00:03",
    endTime: "2026-11-30 20:01:03",
    functions: [
      {
        funcName: "func_itsm_atom_exec_status",
        funcChName: "集群状态校验",
        status: "FAILED",
        maxRetryNum: 3,
        confirm: "N",
        funcType: "ITSM",
        manual: "Y",
        retry: 2,
      },
      {
        funcName: "func_itsm_atom_pre_check",
        funcChName: "发布前检查",
        status: "SUCCESS",
        maxRetryNum: 3,
        confirm: "N",
        funcType: "ITSM",
        manual: "Y",
        retry: 0,
      },
      {
        funcName: "func_itsm_atom_notify",
        funcChName: "结果通知",
        status: "CONFIRM",
        maxRetryNum: 3,
        confirm: "Y",
        funcType: "ITSM",
        manual: "Y",
        retry: 1,
      },
    ],
  },
  {
    nodeId: 550611,
    nodeName: "PAY-ITSM-发布节点-02",
    planId: 98858,
    atomId: 1310538,
    atomName: "配置对比",
    atomStatus: "FAILED",
    idc: "SH-03",
    planName: "PAY_ITSM_2026-11-30",
    beginTime: "2026-11-30 20:10:00",
    planStart: "2026-11-30 20:10:00",
    planEnd: "2026-11-30 21:10:00",
    startTime: "2026-11-30 20:10:05",
    endTime: "2026-11-30 20:11:20",
    functions: [
      {
        funcName: "func_config_diff",
        funcChName: "配置差异比对",
        status: "FAILED",
        maxRetryNum: 2,
        confirm: "N",
        funcType: "CONFIG",
        manual: "Y",
        retry: 1,
      },
      {
        funcName: "func_config_apply",
        funcChName: "配置下发",
        status: "SUCCESS",
        maxRetryNum: 2,
        confirm: "N",
        funcType: "CONFIG",
        manual: "Y",
        retry: 0,
      },
    ],
  },
  {
    nodeId: 550612,
    nodeName: "DASP-CHG-数据库节点-01",
    planId: 98859,
    atomId: 1310540,
    atomName: "数据库脚本执行",
    atomStatus: "FAILED",
    idc: "GZ-01",
    planName: "DASP_CHG_2026-11-30",
    beginTime: "2026-11-30 21:00:00",
    planStart: "2026-11-30 21:00:00",
    planEnd: "2026-11-30 22:00:00",
    startTime: "2026-11-30 21:00:02",
    endTime: "2026-11-30 21:12:40",
    functions: [
      {
        funcName: "func_db_exec_sql",
        funcChName: "SQL执行",
        status: "FAILED",
        maxRetryNum: 3,
        confirm: "N",
        funcType: "DB",
        manual: "Y",
        retry: 3,
      },
      {
        funcName: "func_db_verify",
        funcChName: "数据校验",
        status: "SKIP",
        maxRetryNum: 1,
        confirm: "N",
        funcType: "DB",
        manual: "Y",
        retry: 0,
      },
    ],
  },
];

/**
 * 异常问题列表的**可变**数据源。
 * 标注（annotateIssue）改的就是这里 —— 改完重新查列表就能看到新状态。
 */
const ISSUES = [
  {
    aait_issue_id: 1152,
    aai_instance_atom_id: 1310537,
    aai_instance_node_id: 550610,
    aai_atom_name: "集群状态验证(中间件)",
    aai_function_name: "func_itsm_atom_exec_status",
    aait_issue_confirm_status: "已确认",
    aait_issue_root_cause: "中间件集群 3/5 节点未就绪，连接池初始化失败",
    aait_issue_type: "状态非成功",
  },
  {
    aait_issue_id: 1153,
    aai_instance_atom_id: 1310537,
    aai_instance_node_id: 550610,
    aai_atom_name: "集群状态验证(中间件)",
    aai_function_name: "func_itsm_atom_pre_check",
    aait_issue_confirm_status: "待确认",
    aait_issue_root_cause: "预检查返回码 1，需人工确认是否放行",
    aait_issue_type: "状态非成功",
  },
  {
    aait_issue_id: 1154,
    aai_instance_atom_id: 1310537,
    aai_instance_node_id: 550610,
    aai_atom_name: "集群状态验证(中间件)",
    aai_function_name: "func_itsm_atom_notify",
    aait_issue_confirm_status: "待确认",
    aait_issue_root_cause: "结果通知函数处于待确认状态",
    aait_issue_type: "结果待确认",
  },
  {
    aait_issue_id: 1155,
    aai_instance_atom_id: 1310538,
    aai_instance_node_id: 550611,
    aai_atom_name: "配置对比",
    aai_function_name: "func_config_diff",
    aait_issue_confirm_status: "已确认",
    aait_issue_root_cause: "配置项 max_conn 与基线不一致（基线 500，实际 200）",
    aait_issue_type: "状态非成功",
  },
  {
    aait_issue_id: 1156,
    aai_instance_atom_id: 1310538,
    aai_instance_node_id: 550611,
    aai_atom_name: "配置对比",
    aai_function_name: "func_config_apply",
    aait_issue_confirm_status: "非问题",
    aait_issue_root_cause: "下发已成功，告警为基线未同步导致的误报",
    aait_issue_type: "状态非成功",
  },
  {
    aait_issue_id: 1157,
    aai_instance_atom_id: 1310540,
    aai_instance_node_id: 550612,
    aai_atom_name: "数据库脚本执行",
    aai_function_name: "func_db_exec_sql",
    aait_issue_confirm_status: "已确认",
    aait_issue_root_cause: "SQL 执行超时（>600s），锁等待未释放",
    aait_issue_type: "执行超时",
  },
  {
    aait_issue_id: 1158,
    aai_instance_atom_id: 1310540,
    aai_instance_node_id: 550612,
    aai_atom_name: "数据库脚本执行",
    aai_function_name: "func_db_verify",
    aait_issue_confirm_status: "已解决",
    aait_issue_root_cause: "校验脚本重跑通过，数据一致",
    aait_issue_type: "状态非成功",
  },
];

/* ------------------------------ 工具 ------------------------------ */

/** 深拷贝：页面拿到的一定是副本，避免它改本地数据 */
function copy(value) {
  return JSON.parse(JSON.stringify(value));
}

/** 分钟前的时间戳（毫秒），让日志时间看着是「刚发生」 */
function minutesAgo(n) {
  return Date.now() - n * 60 * 1000;
}

/** 按节点找原子（mock 里一个节点一个原子） */
function findNode(aniInstanceNodeId) {
  return (
    NODES.find((n) => String(n.nodeId) === String(aniInstanceNodeId)) || null
  );
}

/** 由节点生成 queryAotmOfNode 的原子对象（字段与真实接口同形） */
function buildAtom(node) {
  const retry = {};
  const funcStatus = {};
  node.functions.forEach((f, i) => {
    retry[f.funcName] = f.retry;
    funcStatus[f.funcName] = {
      desc: f.status === "SUCCESS" ? "执行成功" : "执行失败",
      next: `2026-11-30 20:0${i}:5${i}`,
    };
  });
  return {
    aaiInstanceAtomId: node.atomId,
    aaiInstanceNodeId: node.nodeId,
    aaiAtomName: node.atomName,
    aaiAtomStatus: node.atomStatus,
    aaiOrderId: `ITSM-CHG-2026-${node.nodeId}`,
    aaiAtomPlanStarttime: node.planStart,
    aaiAtomPlanEndtime: node.planEnd,
    aaiStartTime: node.startTime,
    aaiEndTime: node.endTime,
    totalFunctionCount: node.functions.length,
    failedFunctionCount: node.functions.filter((f) => f.status === "FAILED")
      .length,
    aaiAtomConfig: JSON.stringify({
      idc: node.idc,
      beginTime: node.beginTime,
      module: node.planName,
    }),
    aaiRetryTimes: JSON.stringify(retry),
    aaiAtomFuncStatus: JSON.stringify(funcStatus),
    functions: copy(node.functions).map((f) => {
      // retry 是 mock 内部用的字段，函数行对外不暴露（真实接口也没有）
      delete f.retry;
      return f;
    }),
  };
}

/* ------------------------------ 接口实现 ------------------------------ */

/**
 * 查询异常问题列表（mock）
 * 支持 date / confirm_status 过滤与 page / per_page 分页，返回结构与真实接口一致。
 */
export function getIssueList({ date, page = 1, per_page = 20, confirm_status } = {}) {
  let list = ISSUES.map((it) => {
    const node = findNode(it.aai_instance_node_id) || {};
    return Object.assign(copy(it), {
      arip_exec_date: date,
      arip_exec_plan_name: node.planName,
      // 列表新增的两个字段（真实接口同样返回）：节点名称 + 执行计划 id
      ani_instance_node_name: node.nodeName,
      arip_exec_plan_id: node.planId,
      aai_workflow_instance_id: 64082,
      aait_issue_related_order: null,
      create_by: "release_issue_review",
      create_time: "2026-12-01 09:59:16",
      update_by: "issue_annotate",
      update_time: "2026-12-01 10:46:37",
      remark: "",
    });
  });
  if (confirm_status) {
    list = list.filter((it) => it.aait_issue_confirm_status === confirm_status);
  }
  const size = Number(per_page) || 20;
  const current = Number(page) || 1;
  const total = list.length;
  const start = (current - 1) * size;
  return {
    code: 0,
    msg: "查询成功",
    data: {
      has_next: start + size < total,
      has_prev: current > 1,
      items: list.slice(start, start + size),
      page: current,
      page_size: size,
      total,
      total_pages: Math.max(1, Math.ceil(total / size)),
    },
  };
}

/**
 * 标注（mock）：改 store 里的问题状态 + 原因说明，返回 { code: 0, data: {}, msg: '标注成功' }
 */
export function annotateIssue({ issueId, confirmStatus, rootCause }) {
  const hit = ISSUES.find((it) => String(it.aait_issue_id) === String(issueId));
  if (hit) {
    hit.aait_issue_confirm_status = confirmStatus;
    hit.aait_issue_root_cause = rootCause;
  }
  return { code: 0, data: {}, msg: "标注成功" };
}

/**
 * 查询节点下的原子明细（mock）：按 aniInstanceNodeId 找节点，返回该节点的原子数组。
 */
export function queryAotmOfNode({ aniInstanceNodeId } = {}) {
  const node = findNode(aniInstanceNodeId);
  if (!node) {
    return { code: 0, msg: "成功", data: [] };
  }
  return { code: 0, msg: "成功", data: [buildAtom(node)] };
}

/**
 * 最新结果 / 历史结果 / 日志（mock）：三个字段都是**字符串化 JSON**，与真实接口一致。
 */
export function getUniqueInfo({ aelInstanceAtomId, aelFunctionName } = {}) {
  const message = {
    pre: [
      {
        timestamp: minutesAgo(52),
        content: `<b>预采集</b> 开始，函数 <code>${aelFunctionName}</code> 准备执行`,
      },
    ],
    post: [
      {
        timestamp: minutesAgo(48),
        content: `<b>执行</b> 原子 ${aelInstanceAtomId} 调用函数 ${aelFunctionName}`,
      },
      {
        timestamp: minutesAgo(46),
        content: `<span style="color:#c73b3b">ERROR</span> 返回码 1：cluster not ready (3/5)`,
      },
    ],
  };
  /**
   * aelAtomExecuteResult 的结构（与真实接口一致，**不是** pre_content/post_content）：
   *   { timestamp, pre: { timestamp, content }, post: { timestamp, content } }
   * 页面按 Object.keys(pre/post) 判断形态：
   *   pre + post 都有 → 变化比对 + 左右两栏日志
   *   只有 post       → 执行结果（execResultFlag==='Y' 走 tab 表格，否则 JSON）+ 执行日志
   * 这里按函数名造出两种形态，方便把两条分支都点出来看看。
   */
  const name = String(aelFunctionName || "");

  // 预采集 / 执行后的配置（分支①：两边都是配置对象，diff 才有意义）
  const preConfig = {
    max_conn: 500,
    timeout: 600,
    retry: 3,
    module: "PAY-ITSM",
    idc: "BJ-08",
  };
  const postConfig = {
    max_conn: 200,
    timeout: 600,
    retry: 3,
    module: "PAY-ITSM",
    idc: "BJ-08",
  };

  // 表格形态的执行结果（execResultFlag === 'Y'）
  const tableContent = {
    execResultFlag: "Y",
    getresult: [
      {
        cmd: `select host,status from cluster_node where func='${name}'`,
        idc: "BJ-08",
        ret_execute: "SUCCESS",
        sqlCmd: "select",
        uuid: "mock-0001",
        getresult: {
          total: 3,
          rowList: [
            ["HOST", "STATUS", "READY"],
            ["10.2.1.11", "UP", "Y"],
            ["10.2.1.12", "DOWN", "N"],
            ["10.2.1.13", "UP", "Y"],
          ],
        },
      },
    ],
  };

  // 纯 JSON 形态的执行结果
  const jsonContent = {
    execResultFlag: "N",
    summary: "返回码 1：cluster not ready (3/5)",
    detail: { host: "10.2.1.12", status: "DOWN", retry: 2 },
  };

  const executeResult = /sql|diff/.test(name)
    ? {
        // 只有执行结果（pre 为空对象）
        timestamp: minutesAgo(45),
        pre: {},
        post: {
          timestamp: minutesAgo(45),
          content: /diff/.test(name) ? tableContent : jsonContent,
        },
      }
    : {
        // 预采集 + 执行结果都有
        timestamp: minutesAgo(45),
        pre: { timestamp: minutesAgo(52), content: preConfig },
        post: { timestamp: minutesAgo(45), content: postConfig },
      };
  const hisResult = {
    post: [
      {
        timestamp: minutesAgo(70),
        content: { attempt: 1, result: "FAILED", reason: "cluster not ready" },
      },
      {
        timestamp: minutesAgo(60),
        content: { attempt: 2, result: "FAILED", reason: "cluster not ready" },
      },
    ],
  };
  return {
    code: 0,
    msg: "成功",
    data: {
      aelMessage: JSON.stringify(message),
      aelAtomExecuteResult: JSON.stringify(executeResult),
      aelAtomExecuteHisResult: JSON.stringify(hisResult),
    },
  };
}

/**
 * 函数跳过 / 结果确认（mock）：改 store 里的函数状态，让刷新后能看到变化。
 * SKIP -> 'SKIP'，CONFIRM -> 'SUCCESS'（与执行页面简版 mock 的口径一致）。
 */
export function updateFunctionStatus({ aaiInstanceAtomId, operation, functionName } = {}) {
  const node = NODES.find((n) => String(n.atomId) === String(aaiInstanceAtomId));
  const fn = node && node.functions.find((f) => f.funcName === functionName);
  if (fn) {
    fn.status = operation === "SKIP" ? "SKIP" : "SUCCESS";
  }
  return { code: 0, msg: "操作成功" };
}
