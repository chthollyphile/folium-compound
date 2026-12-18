// lib/autoRotate.mjs
// 自动旋转水平角的设置取值与换算：设置面板与渲染端共用同一份默认值、范围与方向约定。

/** 默认旋转速度（度/秒），一圈约 30 秒。 */
export const AUTO_ROTATE_DEFAULT_SPEED = 12;
/** 旋转速度范围（度/秒）。 */
export const AUTO_ROTATE_MIN_SPEED = 1;
export const AUTO_ROTATE_MAX_SPEED = 60;

/** 开关只认明确的 true：旧配置没有这个键时保持关闭。 */
export const isAutoRotateEnabled = (value) => value === true;

/**
 * 方向约定（与「默认水平角」一致）：
 * 顺时针 = 水平角增大，画面里的场景顺时针转；逆时针 = 水平角减小。
 */
export const autoRotateDirectionSign = (direction) => (
    direction === 'ccw' ? -1 : 1
);

/** 速度设置（度/秒）夹到有效范围内；缺失或非法时退回默认值。 */
export const autoRotateSpeed = (value) => (
    typeof value === 'number' && Number.isFinite(value)
        ? Math.min(AUTO_ROTATE_MAX_SPEED, Math.max(AUTO_ROTATE_MIN_SPEED, value))
        : AUTO_ROTATE_DEFAULT_SPEED
);

/**
 * 当前设置对应的水平角速度（弧度/秒）。
 * 正数让水平角持续增大（顺时针），负数持续减小（逆时针）。
 */
export const autoRotateAngularVelocity = (settings) => (
    autoRotateDirectionSign(settings.rotateDirection)
    * autoRotateSpeed(settings.rotateSpeed)
    * (Math.PI / 180)
);
