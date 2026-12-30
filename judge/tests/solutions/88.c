#include <stdio.h>
#include <stdlib.h>
int main(void){int n,q;scanf("%d %d",&n,&q);long long*p=calloc(n+1,8);for(int i=1;i<=n;i++){long long x;scanf("%lld",&x);p[i]=p[i-1]+x;}
while(q--){int l,r;scanf("%d %d",&l,&r);printf("%lld\n",p[r]-p[l-1]);}return 0;}
