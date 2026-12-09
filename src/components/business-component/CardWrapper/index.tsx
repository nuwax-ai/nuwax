import AuthorInfo from '@/components/base/AuthorInfo';
import { EllipsisTooltip } from '@/components/custom/EllipsisTooltip';
import { Skeleton } from 'antd';
import classNames from 'classnames';
import React, { PropsWithChildren } from 'react';
import styles from './index.less';

const cx = classNames.bind(styles);

interface CardWrapperProps {
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  // 底部
  footer?: React.ReactNode;
  // 额外信息
  extra?: React.ReactNode;
  // 内容
  content: string;
  // 描述溢出时是否 hover 展示全文（默认开启；连接器卡片按产品要求关闭）
  contentTooltip?: boolean;
  // 标题
  title: React.ReactNode;
  // 头像
  avatar?: string;
  // 名称
  name: string;
  // 图片
  icon: string;
  // 默认图片
  defaultIcon: string;
  // 图标形态：方形圆角（默认）/ 圆形（智能体、专家等「人」形资源口径）
  iconShape?: 'square' | 'circle';
  // 加载状态
  loading?: boolean;
}

/**
 * 卡片组件
 */
const CardWrapper: React.FC<PropsWithChildren<CardWrapperProps>> = ({
  className,
  onClick,
  footer,
  extra,
  content,
  contentTooltip = true,
  title,
  avatar,
  name,
  icon,
  defaultIcon,
  style,
  iconShape = 'square',
  loading = false,
}) => {
  if (loading) {
    return (
      <div
        className={cx(
          'flex',
          'flex-col',
          'gap-2',
          styles.container,
          iconShape === 'circle' && styles['icon-circle'],
          className,
        )}
        style={{ ...style, height: 170 }}
      >
        <header className={cx('flex', styles.header)} style={{ gap: 8 }}>
          <Skeleton.Avatar
            active
            size="large"
            shape="square"
            className={styles.image}
            style={{
              width: 50,
              height: 50,
              // 骨架屏圆随图标形态（与加载完成后的裁圆口径一致）
              borderRadius: iconShape === 'circle' ? '50%' : 10,
            }}
          />
          <div
            className={cx(
              'flex-1',
              'flex',
              'flex-col',
              'content-between',
              'overflow-hide',
            )}
            style={{ height: 50 }}
          >
            <Skeleton.Input
              active
              size="small"
              style={{ width: '60%', height: 18 }}
            />
            <div
              className={cx('flex', 'items-center', styles['author-rel-info'])}
              style={{ height: 16 }}
            >
              <Skeleton.Avatar
                active
                size="small"
                style={{ width: 16, height: 16, marginRight: 4 }}
              />
              <Skeleton.Input
                active
                size="small"
                style={{ width: 60, height: 14 }}
              />
              <div className={cx('ml-auto')}>
                <Skeleton.Input
                  active
                  size="small"
                  style={{ width: 80, height: 14 }}
                />
              </div>
            </div>
          </div>
        </header>
        <div style={{ marginTop: 4 }}>
          <Skeleton
            active
            paragraph={{ rows: 1, width: ['90%'] }}
            title={false}
          />
        </div>
        <div
          className={cx('flex', 'content-between', 'items-center')}
          style={{ marginTop: 'auto' }}
        >
          <Skeleton.Button
            active
            size="small"
            style={{ width: 60, height: 20 }}
          />
          <div className={cx('flex', 'gap-2')}>
            <Skeleton.Button
              active
              size="small"
              style={{ width: 32, height: 20 }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cx(
        'flex',
        'flex-col',
        'gap-4',
        styles.container,
        iconShape === 'circle' && styles['icon-circle'],
        className,
      )}
      onClick={onClick}
      style={style}
    >
      <header className={cx('flex', styles.header)}>
        <img
          className={cx(styles.image)}
          src={icon || defaultIcon}
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = defaultIcon;
          }}
        />
        <div
          className={cx(
            'flex-1',
            'flex',
            'flex-col',
            'content-between',
            'overflow-hide',
          )}
        >
          {typeof title === 'string' ? (
            <h3 className={cx('text-ellipsis', styles.title)}>{title}</h3>
          ) : (
            <div className={cx('w-full', 'overflow-hide')}>{title}</div>
          )}
          <div
            className={cx('flex', 'items-center', styles['author-rel-info'])}
          >
            {avatar && <AuthorInfo avatar={avatar} name={name} />}
            {extra && (
              <div
                className={cx(
                  'flex',
                  'content-between',
                  'items-center',
                  styles['extra-box'],
                )}
              >
                {extra}
              </div>
            )}
          </div>
        </div>
      </header>
      {content?.length > 0 ? (
        contentTooltip ? (
          <EllipsisTooltip
            text={content}
            maxLines={2}
            className={cx(styles.content)}
          />
        ) : (
          // 等比截断但不挂 hover 浮层：连接器卡片由整卡点击弹窗承载完整信息
          <div className={cx('text-ellipsis-2', styles.content)}>{content}</div>
        )
      ) : (
        // 此卡片此处需要占位
        <div className={cx(styles.content)} />
      )}
      {footer}
    </div>
  );
};

export default CardWrapper;
