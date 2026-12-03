-- ----------------------------
-- 休假报备（常用工具 > 休假报备）菜单
--
-- 一级目录：常用工具（parent_id = 0）
-- 二级菜单：休假报备（parent_id = 2010，component = tool/vacationReport/index）
--
-- ⚠️ 菜单是数据库动态路由，**不用**改 ruoyi-ui/src/router/index.js。
--    入库后重新登录（或刷新页面）即可在侧边栏看到「常用工具」分组。
--
-- 脚本可重复执行（先删后插）。菜单 id 用 2010 / 2011，避开已有的 1xxx / 2000-2005。
-- ----------------------------

delete from sys_menu where menu_id in (2010, 2011);

-- 一级目录
insert into sys_menu values('2010', '常用工具', '0', '5', 'commonTool', null, '', '', 1, 0, 'M', '0', '0', '', 'star', 'admin', sysdate(), '', null, '常用工具目录');

-- 二级菜单
insert into sys_menu values('2011', '休假报备', '2010', '1', 'vacationReport', 'tool/vacationReport/index', '', '', 1, 0, 'C', '0', '0', 'tool:vacationReport:list', 'date', 'admin', sysdate(), '', null, '休假报备菜单');
