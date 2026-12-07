-- ----------------------------
-- 系统组别字典 dict_system_group
--
-- 用途：
--   ① 告警分析页（views/tool/alarmAnalysis）「系统 ID」输入框后面的「组别」下拉框，
--      选中的值作为请求参数 `teamName` 传给接口，页面**默认选中「全量」**（is_default = Y）。
--   ② 同页「查看图表」弹窗里的组别下拉（同一个字典，参数名叫 `team_name`）。
--
-- ⚠️ 本字典 **label 与 value 完全相同**（都是中文文案本身）。
--    所以前端 el-select 绑定的值就是中文，`teamName` 的默认值直接写 '全量'
--    就能和这一项对上 —— 别把 value 改成拼音/英文码，那样默认值会对不上。
-- ⚠️ 「查看图表」接口的 team_name 里，「全量 / 不限定组别」按空串传（见 chart.js 的 toTeamName），
--    其余组别原样传标签。
--
-- 注意：不写 dict_id / dict_code，交给自增，这样脚本可以原样搬到其它环境执行。
--       脚本可重复执行（先删同类型数据再插）。
-- ----------------------------

delete from sys_dict_data where dict_type = 'dict_system_group';
delete from sys_dict_type where dict_type = 'dict_system_group';

insert into sys_dict_type (dict_name, dict_type, status, create_by, create_time, remark)
values ('系统组别', 'dict_system_group', '0', 'admin', sysdate(), '告警分析页系统组别下拉；label 与 value 相同');

insert into sys_dict_data (dict_sort, dict_label, dict_value, dict_type, css_class, list_class, is_default, status, create_by, create_time, remark) values
(0, '不限定组别',        '不限定组别',        'dict_system_group', '', '', 'N', '0', 'admin', sysdate(), ''),
(1, '全量',             '全量',             'dict_system_group', '', '', 'Y', '0', 'admin', sysdate(), '默认项，与前端 teamName 默认值一致'),
(2, '应用SRE（交易）域', '应用SRE（交易）域', 'dict_system_group', '', '', 'N', '0', 'admin', sysdate(), ''),
(3, '应用SRE（外围）域', '应用SRE（外围）域', 'dict_system_group', '', '', 'N', '0', 'admin', sysdate(), ''),
(4, '基础平台域',        '基础平台域',        'dict_system_group', '', '', 'N', '0', 'admin', sysdate(), ''),
(5, '大数据域',          '大数据域',          'dict_system_group', '', '', 'N', '0', 'admin', sysdate(), ''),
(6, '数据库域',          '数据库域',          'dict_system_group', '', '', 'N', '0', 'admin', sysdate(), ''),
(7, '网络域',            '网络域',            'dict_system_group', '', '', 'N', '0', 'admin', sysdate(), ''),
(8, '安全域',            '安全域',            'dict_system_group', '', '', 'N', '0', 'admin', sysdate(), ''),
(9, '机房域',            '机房域',            'dict_system_group', '', '', 'N', '0', 'admin', sysdate(), '');
