-- ----------------------------
-- 休假审批（常用工具 > 休假审批）菜单
--
-- 一级目录「常用工具」已由 sql/vacationReport_menu.sql 建好（menu_id = 2010），
-- 这里只插二级菜单：休假审批（parent_id = 2010，component = tool/vacationApproval/index）
--
-- ⚠️ 菜单是数据库动态路由，**不用**改 ruoyi-ui/src/router/index.js。
--    入库后重新登录（或刷新页面）即可在侧边栏看到。
-- ⚠️ 只删自己这一条（2012），不要连带删 2010 —— 那是「常用工具」目录，
--    删了会让「休假报备」的 parent_id 短暂悬空。
-- ----------------------------

delete from sys_menu where menu_id = 2012;

insert into sys_menu values('2012', '休假审批', '2010', '2', 'vacationApproval', 'tool/vacationApproval/index', '', '', 1, 0, 'C', '0', '0', 'tool:vacationApproval:list', 'checkbox', 'admin', sysdate(), '', null, '休假审批菜单');
