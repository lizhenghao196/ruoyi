<template>
  <div class="app-container table-submit">
    <!-- 页头 -->
    <div class="table-submit__head">
      <div class="table-submit__title-wrap">
        <h2 class="table-submit__title">表格提交</h2>
        <p class="table-submit__desc">
          点击任意一行的「备注」单元格即可编辑：<i
            class="el-icon-check is-ok"
          />
          提交，
          <i class="el-icon-close is-cancel" />
          取消。两种操作后都会重新拉取列表。
        </p>
      </div>
      <el-button
        size="small"
        icon="el-icon-refresh"
        :loading="loading"
        @click="getList"
        >刷新</el-button
      >
    </div>

    <!-- 表格 -->
    <el-table
      v-loading="loading"
      :data="rows"
      border
      stripe
      style="width: 100%"
      empty-text="暂无数据"
      @cell-click="handleCellClick"
    >
      <el-table-column type="index" label="#" width="56" align="center" />

      <el-table-column
        prop="orderNo"
        label="工单号"
        min-width="160"
        show-overflow-tooltip
      />

      <el-table-column
        prop="systemName"
        label="系统名称"
        min-width="180"
        show-overflow-tooltip
      />

      <el-table-column
        prop="applicant"
        label="提交人"
        width="100"
        align="center"
      />

      <el-table-column prop="submitTime" label="提交时间" width="170" />

      <el-table-column prop="status" label="状态" width="100" align="center">
        <template slot-scope="{ row }">
          <el-tag
            :type="statusTagType(row.status)"
            size="small"
            disable-transitions
            >{{ row.status }}</el-tag
          >
        </template>
      </el-table-column>

      <!-- 备注：可点击编辑 -->
      <el-table-column prop="remark" label="备注" min-width="300">
        <template slot-scope="{ row }">
          <!-- 编辑态：输入框 + 对号 + 叉号 -->
          <div v-if="isEditing(row)" class="table-submit__editor" @click.stop>
            <el-input
              v-model="draftRemark"
              class="table-submit__input"
              size="mini"
              maxlength="100"
              placeholder="请输入备注"
              @keyup.enter.native="handleConfirm(row)"
              @keyup.esc.native="handleCancel"
            />
            <button
              type="button"
              class="table-submit__btn is-ok"
              title="提交"
              :disabled="submitting"
              @click.stop="handleConfirm(row)"
            >
              <i class="el-icon-check" />
            </button>
            <button
              type="button"
              class="table-submit__btn is-cancel"
              title="取消"
              :disabled="submitting"
              @click.stop="handleCancel"
            >
              <i class="el-icon-close" />
            </button>
          </div>

          <!-- 展示态：纯文字 -->
          <div
            v-else
            class="table-submit__text"
            :class="{ 'is-empty': !row.remark }"
          >
            {{ row.remark || "点击添加备注" }}
          </div>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script>
import {
  getSubmitList,
  updateRowRemark,
  pickPayload,
} from "@/api/tool/tableSubmit";

export default {
  name: "TableSubmit",
  data() {
    return {
      loading: false,
      submitting: false,
      rows: [],
      // 当前正在编辑的行 id（同时只允许一行处于编辑态），null 表示没有
      editingId: null,
      // 编辑中的备注草稿，提交成功后才写回行数据
      draftRemark: "",
    };
  },
  created() {
    this.getList();
  },
  methods: {
    /** 拉取列表 */
    getList() {
      this.loading = true;
      getSubmitList()
        .then((res) => {
          const payload = pickPayload(res);
          // 载荷可能是数组，也可能是 { rows, total }
          let list = [];
          if (Array.isArray(payload)) {
            list = payload;
          } else if (payload && Array.isArray(payload.rows)) {
            list = payload.rows;
          }
          this.rows = list;
        })
        .catch((err) => {
          this.rows = [];
          this.$modal.msgError((err && err.message) || "查询失败");
        })
        .finally(() => {
          this.loading = false;
        });
    },

    /** 是否处于编辑态（id 统一转字符串比较，避免后端返回 number / string 不一致） */
    isEditing(row) {
      return (
        this.editingId !== null && String(this.editingId) === String(row.id)
      );
    },

    /**
     * 单元格点击
     *
     * 只有点中「备注」列才进入编辑。编辑态下点击由编辑容器 `.stop` 拦下，
     * 不会走到这里（提交后若事件继续冒泡，会立刻又把该行拉回编辑态）。
     */
    handleCellClick(row, column) {
      if (!column || column.property !== "remark") {
        return;
      }
      if (this.isEditing(row)) {
        return;
      }
      this.beginEdit(row);
    },

    /** 进入编辑态并聚焦输入框 */
    beginEdit(row) {
      this.editingId = row.id;
      this.draftRemark = row.remark || "";
      // el-table 的 scoped slot 里拿不到 this.$refs（ref 会注册到表格内部组件），
      // 所以按类名在页面根节点下找输入框
      this.$nextTick(() => {
        const input = this.$el.querySelector(".table-submit__input input");
        if (input) {
          input.focus();
          // 光标放到末尾
          const len = input.value.length;
          if (input.setSelectionRange) {
            input.setSelectionRange(len, len);
          }
        }
      });
    },

    /** 退出编辑态（不重新拉数据） */
    resetEditing() {
      this.editingId = null;
      this.draftRemark = "";
    },

    /**
     * 点对号：把整行数据（备注替换为草稿值）提交给后端
     *
     * 接口还没实现，当前走 mock；提交前把载荷打印到控制台，
     * 后端定好字段后对照这份数据取用即可。
     */
    handleConfirm(row) {
      if (this.submitting) {
        return;
      }
      const payload = {
        ...row,
        remark: (this.draftRemark || "").trim(),
      };
      this.submitting = true;
      // 后端接口未就绪，先把这一行的数据打出来，方便确认传了什么
      // eslint-disable-next-line no-console
      console.info("[表格提交] 提交单行备注，请求载荷：", payload);

      updateRowRemark(payload)
        .then(() => {
          this.$modal.msgSuccess("备注提交成功");
        })
        .catch((err) => {
          this.$modal.msgError((err && err.message) || "备注提交失败");
        })
        .finally(() => {
          this.submitting = false;
          this.resetEditing();
          // 无论成功失败，都重新请求表格数据
          this.getList();
        });
    },

    /** 点叉号：放弃本次编辑，并重新请求表格数据 */
    handleCancel() {
      if (this.submitting) {
        return;
      }
      this.resetEditing();
      this.getList();
    },

    /** 状态标签配色 */
    statusTagType(status) {
      switch (status) {
        case "已通过":
          return "success";
        case "执行中":
          return "warning";
        case "待审核":
          return "info";
        default:
          return "";
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.table-submit {
  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 14px;
  }

  &__title-wrap {
    min-width: 0;
  }

  &__title {
    margin: 0 0 4px;
    font-size: 16px;
    font-weight: 600;
    line-height: 22px;
    color: #1f2733;
    letter-spacing: 0.2px;
  }

  &__desc {
    margin: 0;
    font-size: 12px;
    line-height: 18px;
    color: #8a94a6;

    i {
      font-size: 12px;
      vertical-align: -1px;

      &.is-ok {
        color: #0f9d58;
      }

      &.is-cancel {
        color: #f0503c;
      }
    }
  }

  /* 展示态：与编辑态同高，避免进入 / 退出编辑时行高跳动 */
  &__text {
    height: 28px;
    line-height: 28px;
    font-size: 13px;
    color: #303a4a;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: text;

    &.is-empty {
      color: #b8c0cc;
    }
  }

  /* 编辑态：输入框 + 两个圆形操作按钮 */
  &__editor {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 28px;
  }

  &__input {
    flex: 1 1 auto;
    min-width: 0;

    ::v-deep .el-input__inner {
      height: 28px;
      line-height: 28px;
      padding: 0 8px;
      font-size: 13px;
      border-radius: 6px;
    }
  }

  &__btn {
    flex: 0 0 auto;
    width: 26px;
    height: 26px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    border: 1px solid transparent;
    background: transparent;
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s, border-color 0.15s;

    i {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    &.is-ok {
      color: #0f9d58;
      background: rgba(15, 157, 88, 0.1);
      border-color: rgba(15, 157, 88, 0.24);

      &:hover:not(:disabled) {
        color: #fff;
        background: #0f9d58;
        border-color: #0f9d58;
      }
    }

    &.is-cancel {
      color: #8a94a6;
      background: rgba(31, 39, 51, 0.05);
      border-color: rgba(31, 39, 51, 0.1);

      &:hover:not(:disabled) {
        color: #fff;
        background: #f0503c;
        border-color: #f0503c;
      }
    }
  }
}
</style>
