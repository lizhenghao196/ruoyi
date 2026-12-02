<template>
  <el-dialog
    :visible="visible"
    custom-class="aia-dialog"
    width="520px"
    top="12vh"
    append-to-body
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    @close="onClose"
  >
    <div slot="title" class="aia-title">
      <span class="aia-title__text">标注</span>
      <!-- 把这一行的上下文带上，避免用户忘了自己在标哪一条 -->
      <span class="aia-title__sub" :title="contextText">{{
        contextText
      }}</span>
    </div>

    <el-form
      ref="form"
      class="aia-form"
      :model="form"
      :rules="rules"
      label-width="84px"
      size="small"
    >
      <el-form-item label="问题状态" prop="confirmStatus">
        <!-- 选项来自后台字典 abnormal_issue_status，字典没加载完时下拉是空的（不编兜底值） -->
        <el-select
          v-model="form.confirmStatus"
          placeholder="请选择问题状态"
          style="width: 100%"
        >
          <el-option
            v-for="item in statusOptions"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="原因说明" prop="rootCause">
        <el-input
          v-model="form.rootCause"
          type="textarea"
          :rows="5"
          maxlength="500"
          show-word-limit
          placeholder="请填写问题原因说明"
        />
      </el-form-item>
    </el-form>

    <div slot="footer" class="aia-foot">
      <button type="button" class="aia-btn" @click="onClose">取 消</button>
      <button
        type="button"
        class="aia-btn aia-btn--primary"
        :disabled="submitting"
        @click="submit"
      >
        {{ submitting ? "提交中…" : "确 定" }}
      </button>
    </div>
  </el-dialog>
</template>

<script>
/**
 * 异常问题 —— 标注弹窗
 *
 * 两个字段：
 *   问题状态  el-select，选项来自字典 `abnormal_issue_status`
 *            （已确认 / 待确认 / 非问题 / 已解决；字典的 value 就是**中文值本身**，
 *             因为接口的 confirm_status 收的就是中文）
 *   原因说明  textarea，对应 `aait_issue_root_cause`
 *
 * 打开时**必须**把这一行的默认值回填进去（用户明确要求）：
 *   状态 <- row.aait_issue_confirm_status
 *   说明 <- row.aait_issue_root_cause
 * 回填写在 watch.visible 里而不是 created —— 弹窗是复用的同一个实例，
 * 每次点不同行的「标注」都要重新灌一次值。
 *
 * 提交成功后 `$emit('success')`，由页面负责关弹窗 + 重新查列表
 * （标注接口返回 `data: {}`，没有回填值，本地改那一行会变成「假生效」）。
 */
import { annotateIssue } from "@/api/tool/abnormalIssue";

/** 问题状态字典类型（与 sql/abnormalIssue_dict.sql 里的一致） */
const ISSUE_STATUS_DICT_TYPE = "abnormal_issue_status";

export default {
  name: "IssueAnnotateDialog",
  dicts: [ISSUE_STATUS_DICT_TYPE],
  props: {
    visible: {
      type: Boolean,
      default: false,
    },
    // 当前要标注的那一行（异常问题列表的行，下划线命名）
    issue: {
      type: Object,
      default: null,
    },
  },
  data() {
    return {
      form: {
        confirmStatus: "",
        rootCause: "",
      },
      rules: {
        confirmStatus: [
          { required: true, message: "请选择问题状态", trigger: "change" },
        ],
        rootCause: [
          { required: true, message: "请填写原因说明", trigger: "blur" },
          {
            validator: (rule, value, callback) => {
              if (!String(value || "").trim()) {
                callback(new Error("请填写原因说明"));
                return;
              }
              callback();
            },
            trigger: "blur",
          },
        ],
      },
      // 提交中：按钮置灰 + 文案变「提交中…」，同时挡住重复提交
      submitting: false,
    };
  },
  computed: {
    statusOptions() {
      const list =
        this.dict && this.dict.type ? this.dict.type[ISSUE_STATUS_DICT_TYPE] : null;
      return list || [];
    },
    contextText() {
      const row = this.issue || {};
      const atom = row.aai_atom_name || "—";
      const fn = row.aai_function_name || "—";
      return `${atom} · ${fn}`;
    },
  },
  watch: {
    visible(val) {
      if (!val) {
        return;
      }
      this.resetForm();
    },
  },
  methods: {
    /** 用当前行的值回填表单（点开弹窗时调用） */
    resetForm() {
      const row = this.issue || {};
      this.form = {
        // 空值一律给空串，el-select 拿到 null/undefined 会显示成「未选择」的空白态
        confirmStatus:
          row.aait_issue_confirm_status === null ||
          row.aait_issue_confirm_status === undefined
            ? ""
            : String(row.aait_issue_confirm_status),
        rootCause:
          row.aait_issue_root_cause === null ||
          row.aait_issue_root_cause === undefined
            ? ""
            : String(row.aait_issue_root_cause),
      };
      // 清掉上一次的红色校验提示（否则一打开就是红的）
      this.$nextTick(() => {
        if (this.$refs.form) {
          this.$refs.form.clearValidate();
        }
      });
    },

    submit() {
      if (this.submitting) {
        return;
      }
      const formRef = this.$refs.form;
      if (!formRef) {
        return;
      }
      formRef.validate((valid) => {
        if (!valid) {
          return;
        }
        this.doSubmit();
      });
    },

    async doSubmit() {
      const row = this.issue || {};
      const issueId = row.aait_issue_id;
      if (issueId === undefined || issueId === null || issueId === "") {
        this.$message.error("缺少问题 id，无法标注");
        return;
      }
      this.submitting = true;
      try {
        const res = await annotateIssue({
          issueId,
          confirmStatus: this.form.confirmStatus,
          rootCause: String(this.form.rootCause || "").trim(),
        });
        this.$message.success((res && res.msg) || "标注成功");
        this.$emit("success");
      } catch (e) {
        console.error("[异常问题标注] 请求失败", e);
        this.$message.error((e && e.message) || "标注失败");
      } finally {
        this.submitting = false;
      }
    },

    onClose() {
      if (this.submitting) {
        return;
      }
      this.$emit("close");
    },
  },
};
</script>

<style lang="scss" scoped>
.aia-title {
  display: flex;
  align-items: baseline;
  min-width: 0;
  // 给右上角 × 让位（el-dialog__headerbtn 是 absolute right:20px）
  padding-right: 40px;

  &__text {
    flex: none;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: 0.2px;
    color: #1f2937;
  }

  &__sub {
    flex: 0 1 auto;
    min-width: 0;
    margin-left: 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: #64748b;
  }
}

.aia-form {
  padding-top: 4px;
}

.aia-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.aia-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 32px;
  padding: 0 18px;
  margin-left: 10px;
  border: 1px solid #dcdfe6;
  border-radius: 6px;
  background: #fff;
  color: #5b6b82;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.2px;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease,
    color 0.16s ease;

  &:hover:not(:disabled) {
    border-color: #a9c9ec;
    color: #2b7fd4;
  }

  &--primary {
    border-color: #2b7fd4;
    background: #2b7fd4;
    color: #fff;

    &:hover:not(:disabled) {
      border-color: #1f6fbf;
      background: #1f6fbf;
      color: #fff;
    }
  }

  &:disabled {
    cursor: default;
    opacity: 0.6;
  }
}
</style>

<!--
  弹窗 append-to-body，挂在 body 下 —— 页面根节点声明的 CSS 变量继承不到，
  el-dialog 内部样式也必须用非 scoped 块覆盖（与 execPageSimple 的 add-dialog 同一做法）。
-->
<style lang="scss">
.aia-dialog {
  border-radius: 8px;
  max-width: calc(100vw - 40px);

  .el-dialog__header {
    padding: 16px 22px 14px;
    border-bottom: 1px solid #e6eaf2;
  }

  .el-dialog__headerbtn {
    top: 18px;
    right: 20px;
    font-size: 16px;
  }

  .el-dialog__body {
    padding: 18px 22px 4px;
  }

  .el-dialog__footer {
    padding: 10px 22px 16px;
  }
}
</style>
