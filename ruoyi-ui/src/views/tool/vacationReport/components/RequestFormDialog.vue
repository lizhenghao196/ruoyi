<template>
  <el-dialog
    :title="dialogTitle"
    :visible.sync="visible"
    width="480px"
    append-to-body
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    custom-class="vr-dialog"
    @closed="handleClosed"
  >
    <el-form
      ref="form"
      :model="form"
      :rules="rules"
      label-width="100px"
      size="small"
      class="vr-form"
      @submit.native.prevent
    >
      <el-form-item label="申请者" prop="applicant">
        <!-- 申请者一变，代班候选人就跟着变：清空已选 + 重新拉取 -->
        <el-select
          v-model="form.applicant"
          class="vr-form__control"
          placeholder="请选择申请者"
          filterable
          :loading="applicantLoading"
          @change="handleApplicantChange"
        >
          <el-option
            v-for="name in applicantOptions"
            :key="name"
            :label="name"
            :value="name"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="休假日期" prop="date">
        <!-- 默认只能选今天及以后：由 datePickerOptions.disabledDate 拦住过去的日期 -->
        <el-date-picker
          v-model="form.date"
          class="vr-form__control"
          type="date"
          value-format="yyyy-MM-dd"
          format="yyyy-MM-dd"
          placeholder="请选择休假日期"
          :clearable="false"
          :picker-options="datePickerOptions"
          @change="handleDateChange"
        />
      </el-form-item>

      <el-form-item label="休假时长" prop="timeList">
        <el-select
          v-model="form.timeList"
          class="vr-form__control"
          placeholder="请选择休假时长"
          :loading="timeLoading"
        >
          <el-option
            v-for="item in timeOptions"
            :key="item"
            :label="item"
            :value="item"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="休假类型" prop="typeList">
        <el-select
          v-model="form.typeList"
          class="vr-form__control"
          placeholder="请选择休假类型"
          :loading="typeLoading"
        >
          <el-option
            v-for="item in typeOptions"
            :key="item"
            :label="item"
            :value="item"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="代班同事" prop="substitute">
        <!--
          候选人跟「休假日期」绑定：日期一改就重新拉一次，已选的同事同时清空。
          loading 单独一个变量，避免和其他下拉串味。
        -->
        <el-select
          v-model="form.substitute"
          class="vr-form__control"
          placeholder="请选择代班同事"
          :loading="substituteLoading"
        >
          <el-option
            v-for="name in substituteOptions"
            :key="name"
            :label="name"
            :value="name"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="申请者手机号" prop="phone">
        <el-input
          v-model.trim="form.phone"
          class="vr-form__control"
          maxlength="11"
          placeholder="请输入申请者手机号"
        />
      </el-form-item>
    </el-form>

    <!--
      提交失败的详细原因：后端失败时 msg 常为空，真实原因放在 data 里
      （如 "插入失败: (1062, Duplicate entry '2026-12-03-李正皓' for key 'idx_date_applicant')"）
    -->
    <div v-if="submitError" class="vr-form__error">
      <div class="vr-form__error-title">报错了，原因如下：</div>
      <div class="vr-form__error-body">{{ submitError }}</div>
    </div>

    <span slot="footer" class="vr-dialog__footer">
      <el-button size="small" @click="visible = false">取消</el-button>
      <el-button
        size="small"
        type="primary"
        :loading="submitting"
        @click="handleSubmit"
        >提交</el-button
      >
    </span>
  </el-dialog>
</template>

<script>
import {
  getVacationOptions,
  getSubstituteOptions,
  submitVacationRequest,
  updateVacationRequest,
  pickPayload,
  toOptionList,
} from "@/api/tool/vacationReport";

/** 今天（'YYYY-MM-DD'），作为休假日期的默认值 */
function todayStr() {
  const d = new Date();
  const pad = (n) => (n < 10 ? `0${n}` : String(n));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 手机号：11 位、1 开头、第二位 3-9 */
const PHONE_PATTERN = /^1[3-9]\d{9}$/;

export default {
  name: "VacationRequestDialog",
  props: {
    /**
     * 当前登录用户的中文名（页面用 mapState 取的 nickName）。
     * 两个用途：
     *   ① 提交时作为 `filler`（填写者）—— 弹窗里不展示这个字段
     *   ② 申请者下拉默认选中自己（报备自己休假是最常见的情况）
     */
    nickName: {
      type: String,
      default: "",
    },
  },
  data() {
    return {
      visible: false,
      submitting: false,
      // 提交失败的原因（展示在弹窗底部，空字符串表示不显示）
      submitError: "",

      /**
       * 编辑态：该行的原始 { applicant, date }。
       * null = 新增；有值 = 修改（提交时作为 where 的筛选条件）。
       * ⚠️ 必须存**原始值**，因为用户可能把日期改掉，where 仍要指向旧记录。
       */
      origin: null,

      // 三个固定下拉各自的 loading，分开管理，谁在加载谁转圈
      applicantLoading: false,
      timeLoading: false,
      typeLoading: false,
      substituteLoading: false,

      applicantOptions: [],
      timeOptions: [],
      typeOptions: [],
      substituteOptions: [],

      // 请求序号：日期快速切换时，只认最后一次请求的返回，防止旧结果覆盖新结果
      substituteSeq: 0,

      form: {
        applicant: "",
        date: "",
        timeList: "",
        typeList: "",
        substitute: "",
        phone: "",
      },

      rules: {
        applicant: [
          { required: true, message: "请选择申请者", trigger: "change" },
        ],
        date: [{ required: true, message: "请选择休假日期", trigger: "change" }],
        timeList: [
          { required: true, message: "请选择休假时长", trigger: "change" },
        ],
        typeList: [
          { required: true, message: "请选择休假类型", trigger: "change" },
        ],
        substitute: [
          { required: true, message: "请选择代班同事", trigger: "change" },
        ],
        phone: [
          { required: true, message: "请输入申请者手机号", trigger: "blur" },
          {
            pattern: PHONE_PATTERN,
            message: "请输入正确的 11 位手机号",
            trigger: "blur",
          },
        ],
      },

      // 只能选今天及以后
      datePickerOptions: {
        disabledDate(time) {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          return time.getTime() < today.getTime();
        },
      },
    };
  },
  computed: {
    isEdit() {
      return !!this.origin;
    },
    dialogTitle() {
      return this.isEdit ? "修改报备" : "新增报备";
    },
  },
  methods: {
    /**
     * 页面通过 ref 调用：打开弹窗并初始化
     * @param {Object} [row] 传了就是「修改」，不传是「新增」
     */
    open(row) {
      this.resetForm();
      if (row) {
        this.origin = { applicant: row.applicant, date: row.date };
        this.form = {
          applicant: row.applicant || "",
          date: row.date || "",
          timeList: row.timeList || "",
          typeList: row.typeList || "",
          substitute: row.substitute || "",
          phone: row.phone || "",
        };
      }
      this.visible = true;
      this.loadBaseOptions();
    },

    resetForm() {
      this.origin = null;
      this.submitError = "";
      this.form = {
        // 申请者默认是当前登录人，可改（代人报备的场景）
        applicant: this.nickName || "",
        date: todayStr(),
        timeList: "",
        typeList: "",
        substitute: "",
        phone: "",
      };
      this.applicantOptions = [];
      this.timeOptions = [];
      this.typeOptions = [];
      this.substituteOptions = [];
      this.substituteSeq += 1; // 作废上一轮还没回来的请求
      this.$nextTick(() => {
        if (this.$refs.form) {
          this.$refs.form.clearValidate();
        }
      });
    },

    /**
     * 打开时拉三个固定下拉，并按默认日期拉一次代班同事。
     * 三个固定下拉互不依赖，用 Promise.all 一起发。
     */
    loadBaseOptions() {
      this.applicantLoading = true;
      this.timeLoading = true;
      this.typeLoading = true;

      Promise.all([
        getVacationOptions("applicant"),
        getVacationOptions("timeList"),
        getVacationOptions("typeList"),
      ])
        .then(([applicantRes, timeRes, typeRes]) => {
          this.applicantOptions = toOptionList(pickPayload(applicantRes));
          this.timeOptions = toOptionList(pickPayload(timeRes));
          this.typeOptions = toOptionList(pickPayload(typeRes));
        })
        .catch((err) => {
          this.$modal.msgError((err && err.message) || "下拉数据加载失败");
        })
        .finally(() => {
          this.applicantLoading = false;
          this.timeLoading = false;
          this.typeLoading = false;
        });

      // 代班同事：executeDate 必填，用表单里的默认日期
      this.loadSubstitutes();
    },

    /**
     * 拉代班同事（executeDate = 当前休假日期，applicant = 申请者下拉的值）
     * ⚠️ 两个参数都是必传：候选人是「那一天谁有空、且不是申请人本人」，
     *    所以**休假日期或申请者任一变化都要重新调用**（见 resetSubstitutes）。
     */
    loadSubstitutes() {
      const executeDate = this.form.date;
      const applicant = this.form.applicant;
      if (!executeDate || !applicant) {
        this.substituteOptions = [];
        this.substituteLoading = false;
        return;
      }
      const seq = this.substituteSeq + 1;
      this.substituteSeq = seq;
      this.substituteLoading = true;

      getSubstituteOptions(executeDate, applicant)
        .then((res) => {
          if (seq !== this.substituteSeq) {
            return; // 已经有更新的请求了，丢弃这次结果
          }
          this.substituteOptions = toOptionList(pickPayload(res));
        })
        .catch((err) => {
          if (seq !== this.substituteSeq) {
            return;
          }
          this.substituteOptions = [];
          this.$modal.msgError((err && err.message) || "代班同事加载失败");
        })
        .finally(() => {
          if (seq === this.substituteSeq) {
            this.substituteLoading = false;
          }
        });
    },

    /**
     * 代班候选依赖「休假日期 + 申请者」两个条件，任一变化都走这里：
     * 清空已选 → 清掉校验 → 重新拉候选。
     */
    resetSubstitutes() {
      this.form.substitute = "";
      this.substituteOptions = [];
      this.$nextTick(() => {
        if (this.$refs.form) {
          this.$refs.form.clearValidate("substitute");
        }
      });
      this.loadSubstitutes();
    },

    /** 休假日期变化 */
    handleDateChange() {
      this.resetSubstitutes();
    },

    /** 申请者变化 */
    handleApplicantChange() {
      this.resetSubstitutes();
    },

    handleSubmit() {
      if (this.submitting) {
        return;
      }
      this.$refs.form.validate((valid) => {
        if (!valid) {
          return;
        }
        this.submitting = true;
        this.submitError = "";
        const form = {
          applicant: this.form.applicant,
          date: this.form.date,
          timeList: this.form.timeList,
          typeList: this.form.typeList,
          substitute: this.form.substitute,
          phone: this.form.phone,
        };
        // 修改：where 用 origin（这一行的原始值）定位，form 是改后的值
        // 新增：直接把表单交上去，额外带 filler（填写者 = 当前登录用户中文名）
        const task = this.isEdit
          ? updateVacationRequest({ origin: this.origin, form })
          : submitVacationRequest({ ...form, filler: this.nickName });

        task
          .then(() => {
            this.submitError = "";
            this.$modal.msgSuccess(this.isEdit ? "修改成功" : "报备提交成功");
            this.visible = false;
            this.$emit("success");
          })
          .catch((err) => {
            // 不再弹 toast（拦截器已经弹过），统一展示在弹窗底部，把后端 data 的原因露出来
            this.submitError = this.describeError(
              err,
              this.isEdit ? "修改失败" : "报备提交失败"
            );
          })
          .finally(() => {
            this.submitting = false;
          });
      });
    },

    /**
     * 从错误对象里取出「给人看的」原因。
     *
     * 优先级：payload.data（后端把真实原因放这里，msg 常为空）
     *        → err.message（拦截器拼的提示）
     *        → fallback（兜底文案）
     *
     * ⚠️ 拦截器在非成功码分支可能 reject 字符串（如 'error'），那种情况
     *    取不到 message，直接落到 fallback。
     */
    describeError(err, fallback) {
      const payload = err && err.payload;
      const data = payload && payload.data;
      if (data !== undefined && data !== null && data !== "") {
        return typeof data === "string" ? data : JSON.stringify(data, null, 2);
      }
      if (err && err.message) {
        return err.message;
      }
      return fallback;
    },

    handleClosed() {
      // 关闭动画结束时如果弹窗又被打开了（连点两次「新增报备」），不要清空刚初始化的表单
      if (this.visible) {
        return;
      }
      // 关闭后作废在途请求，避免下次打开被上一次的结果污染
      this.substituteSeq += 1;
      this.submitting = false;
      this.resetForm();
    },
  },
};
</script>

<style lang="scss" scoped>
.vr-form {
  padding-right: 8px;

  &__control {
    width: 100%;
  }

  ::v-deep .el-form-item {
    margin-bottom: 18px;
  }

  ::v-deep .el-form-item__label {
    font-size: 13px;
    color: #5a6474;
  }

  /* 提交失败提示：贴底展示后端 data 里的原始原因 */
  &__error {
    margin: 0 0 14px;
    padding: 10px 12px;
    background: #fef3f2;
    border: 1px solid #fbd5d1;
    border-radius: 6px;
  }

  &__error-title {
    margin-bottom: 4px;
    font-size: 12px;
    font-weight: 600;
    color: #d93a45;
  }

  &__error-body {
    max-height: 132px;
    overflow-y: auto;
    font-family: Consolas, Monaco, "Courier New", monospace;
    font-size: 12px;
    line-height: 1.6;
    color: #a12c35;
    white-space: pre-wrap;
    word-break: break-all;
  }
}
</style>

<style lang="scss">
/* append-to-body：弹窗被挪到 body 下，scoped 样式够不到，所以这一段不加 scoped */
.vr-dialog {
  border-radius: 10px;
  overflow: hidden;

  .el-dialog__header {
    padding: 18px 22px 12px;
    border-bottom: 1px solid #eef1f6;
  }

  .el-dialog__title {
    font-size: 15px;
    font-weight: 600;
    color: #1f2733;
  }

  .el-dialog__body {
    padding: 20px 22px 4px;
  }

  .el-dialog__footer {
    padding: 6px 22px 18px;
  }

  .vr-dialog__footer {
    display: flex;
    justify-content: flex-end;
  }
}
</style>
