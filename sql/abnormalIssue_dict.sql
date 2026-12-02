-- ----------------------------
-- 异常问题（系统工具 > 异常问题）字典 + 菜单
--
-- 字典：abnormal_issue_status —— 问题状态
--   ⚠️ dict_value 就是**中文值本身**（已确认 / 待确认 / 非问题 / 已解决），
--      不是编码。原因：接口的 confirm_status 入参、返回的 aait_issue_confirm_status
--      都是中文值，字典 value 必须与之一致，dict-tag 才能匹配上、
--      下拉选出来的值才能直接当接口参数用。
--
-- list_class 决定 dict-tag 的颜色（Element el-tag 的 type）：
--   待确认 -> warning（琥珀，等人处理）
--   已确认 -> primary（蓝，正常态）
--   非问题 -> info（灰，不算问题）
--   已解决 -> success（绿，已闭环）
--
-- 脚本可重复执行（先删同类型数据再插）。
-- 执行后记得清一下 Redis 里的字典缓存：del sys_dict:abnormal_issue_status
-- （不清的话后端可能还返回上一次的空结果）。
-- ----------------------------

delete from sys_dict_data where dict_type = 'abnormal_issue_status';
delete from sys_dict_type where dict_type = 'abnormal_issue_status';

insert into sys_dict_type (dict_name, dict_type, status, create_by, create_time, remark)
values ('异常问题状态', 'abnormal_issue_status', '0', 'admin', sysdate(), '异常问题页面的问题状态，value 即中文值（接口收中文）');

insert into sys_dict_data (dict_sort, dict_label, dict_value, dict_type, css_class, list_class, is_default, status, create_by, create_time, remark) values
(1, '待确认', '待确认', 'abnormal_issue_status', '', 'warning', 'N', '0', 'admin', sysdate(), '待人工确认'),
(2, '已确认', '已确认', 'abnormal_issue_status', '', 'primary', 'Y', '0', 'admin', sysdate(), '已确认是问题（页面默认选中）'),
(3, '非问题', '非问题', 'abnormal_issue_status', '', 'info',    'N', '0', 'admin', sysdate(), '经核实不是问题'),
(4, '已解决', '已解决', 'abnormal_issue_status', '', 'success', 'N', '0', 'admin', sysdate(), '问题已处理完成');

-- ----------------------------
-- 菜单：系统工具（parent_id = 3）下，排在最后
-- ----------------------------
delete from sys_menu where menu_id = 2005;

insert into sys_menu values('2005', '异常问题', '3', '20', 'abnormalIssue', 'tool/abnormalIssue/index', '', '', 1, 0, 'C', '0', '0', 'tool:abnormalIssue:list', 'bug', 'admin', sysdate(), '', null, '异常问题菜单');
