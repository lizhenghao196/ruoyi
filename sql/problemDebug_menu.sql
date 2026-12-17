-- 问题调试菜单（常用工具下）
-- 页面：ruoyi-ui/src/views/tool/problemDebug/index.vue
-- 内容：el-select 设置 filterable + multiple、500 个选项、需选 100 个时的几种批量选择方案对比
-- 说明：可重复执行（先按 menu_id 清理再插入）
delete from sys_menu where menu_id = 2013;

insert into sys_menu values('2013', '问题调试', '2010', '3', 'problemDebug', 'tool/problemDebug/index', '', '', 1, 0, 'C', '0', '0', 'tool:problemDebug:list', 'bug', 'admin', sysdate(), '', null, '问题调试：el-select 多选批量选择方案对比');
